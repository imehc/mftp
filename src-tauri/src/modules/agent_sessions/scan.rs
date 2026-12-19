use std::collections::HashMap;
use std::time::{Duration, Instant};

use super::discovery::Candidate;
use super::model::{AgentSessionScanProgress, SessionAgent};

const BATCH_PER_AGENT: usize = 16;

// Share the global deadline across sources without switching on every file.
// Multiple roots of the same agent share a quota. Presentation order is set
// independently, after indexing.
pub(super) fn index_order(mut candidates: Vec<Candidate>) -> impl Iterator<Item = Candidate> {
    // File time is a scheduling hint only. The final index uses transcript time.
    candidates.sort_by_cached_key(|candidate| {
        std::cmp::Reverse(candidate.path.metadata().and_then(|m| m.modified()).ok())
    });
    let mut counts = HashMap::new();
    let mut rounds = Vec::new();
    for candidate in candidates {
        let count = counts.entry(candidate.agent).or_insert(0);
        let round = *count / BATCH_PER_AGENT;
        *count += 1;
        if round == rounds.len() {
            rounds.push(Vec::new());
        }
        rounds[round].push(candidate);
    }
    rounds.into_iter().flatten()
}

pub(super) struct Scan<'a> {
    send: &'a mut dyn FnMut(AgentSessionScanProgress),
    last: Option<(SessionAgent, Option<u32>, Instant)>,
    #[cfg(all(debug_assertions, not(test)))]
    timings: HashMap<SessionAgent, Duration>,
}

impl<'a> Scan<'a> {
    pub fn new(send: &'a mut dyn FnMut(AgentSessionScanProgress)) -> Self {
        Self {
            send,
            last: None,
            #[cfg(all(debug_assertions, not(test)))]
            timings: Default::default(),
        }
    }

    pub fn report(&mut self, agent: SessionAgent, processed: u32, total: Option<u32>) {
        // Report transitions before the expensive read, even for one large file.
        // During a long run of the same agent, bound the event rate.
        if let Some((previous, phase, time)) = self.last {
            if agent == previous
                && phase == total
                && total != Some(processed)
                && (total.is_none() || time.elapsed() < Duration::from_millis(150))
            {
                return;
            }
            #[cfg(all(debug_assertions, not(test)))]
            {
                *self.timings.entry(previous).or_default() += time.elapsed();
            }
        }
        self.last = Some((agent, total, Instant::now()));
        (self.send)(AgentSessionScanProgress {
            agent,
            processed,
            total,
            preview: None,
        });
    }

    pub fn preview(
        &mut self,
        snapshot: super::model::AgentSessionsSnapshot,
        agent: SessionAgent,
        processed: u32,
        total: u32,
    ) {
        (self.send)(AgentSessionScanProgress {
            agent,
            processed,
            total: Some(total),
            preview: Some(snapshot),
        });
    }
}

#[cfg(all(debug_assertions, not(test)))]
impl Drop for Scan<'_> {
    fn drop(&mut self) {
        use std::io::Write;

        if let Some((agent, _, since)) = self.last {
            *self.timings.entry(agent).or_default() += since.elapsed();
        }
        for (agent, elapsed) in &self.timings {
            let _ = writeln!(
                std::io::stderr(),
                "agent_sessions: {} {} ms",
                agent.slug(),
                elapsed.as_millis()
            );
        }
    }
}
