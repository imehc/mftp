#[derive(PartialEq, Eq, Debug)]
pub(crate) enum Revision {
    Unchanged,
    Copied,
    Replaced,
}

pub(crate) struct CopyRevision {
    before: u32,
    copied: Option<u32>,
}
impl CopyRevision {
    pub(crate) fn new(before: u32) -> Self {
        Self {
            before,
            copied: None,
        }
    }
    pub(crate) fn observe(&mut self, sequence: u32) -> Revision {
        match self.copied {
            Some(first) if first != sequence => Revision::Replaced,
            Some(_) => Revision::Copied,
            None if self.before == sequence => Revision::Unchanged,
            None => {
                self.copied = Some(sequence);
                Revision::Copied
            }
        }
    }
}

#[cfg(test)]
#[path = "copy_revision_tests.rs"]
mod tests;
