use super::*;
use std::io::{self, Cursor, Read, Seek, SeekFrom};

struct MemSource(Cursor<Vec<u8>>);

impl Read for MemSource {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        self.0.read(buf)
    }
}

impl Seek for MemSource {
    fn seek(&mut self, pos: SeekFrom) -> io::Result<u64> {
        self.0.seek(pos)
    }
}

impl MediaSource for MemSource {
    fn is_seekable(&self) -> bool {
        true
    }

    fn byte_len(&self) -> Option<u64> {
        Some(self.0.get_ref().len() as u64)
    }
}

fn mp4_box(kind: &[u8; 4], payload: &[u8]) -> Vec<u8> {
    let len = (8 + payload.len()) as u32;
    let mut out = Vec::with_capacity(len as usize);
    out.extend_from_slice(&len.to_be_bytes());
    out.extend_from_slice(kind);
    out.extend_from_slice(payload);
    out
}

fn full_box(kind: &[u8; 4], version: u8, flags: u32, payload: &[u8]) -> Vec<u8> {
    let mut body = Vec::with_capacity(4 + payload.len());
    body.push(version);
    body.extend_from_slice(&flags.to_be_bytes()[1..]);
    body.extend_from_slice(payload);
    mp4_box(kind, &body)
}

/// Build a minimal fragmented MP4 (fMP4 / m4s) with mdhd.duration = 0,
/// mvex/trex, and 3 fragments of ~1 second each (48kHz), mimicking Bilibili DASH AAC.
fn build_minimal_fmp4() -> Vec<u8> {
    let timescale: u32 = 48_000;
    let mut ftyp = Vec::new();
    ftyp.extend_from_slice(b"iso5");
    ftyp.extend_from_slice(&1u32.to_be_bytes());
    ftyp.extend_from_slice(b"iso5dashmp41");
    let ftyp_box = mp4_box(b"ftyp", &ftyp);

    let mut mvhd = vec![0u8; 96];
    mvhd[8..12].copy_from_slice(&timescale.to_be_bytes());
    mvhd[12..16].copy_from_slice(&0u32.to_be_bytes());
    mvhd[16..20].copy_from_slice(&0x0001_0000u32.to_be_bytes());
    mvhd[20..22].copy_from_slice(&0x0100u16.to_be_bytes());
    mvhd[32..36].copy_from_slice(&0x0001_0000u32.to_be_bytes());
    mvhd[48..52].copy_from_slice(&0x0001_0000u32.to_be_bytes());
    mvhd[64..68].copy_from_slice(&0x4000_0000u32.to_be_bytes());
    mvhd[92..96].copy_from_slice(&2u32.to_be_bytes());
    let mvhd_box = full_box(b"mvhd", 0, 0, &mvhd);

    let mut tkhd = vec![0u8; 80];
    tkhd[8..12].copy_from_slice(&1u32.to_be_bytes());
    tkhd[36..40].copy_from_slice(&0x0001_0000u32.to_be_bytes());
    tkhd[52..56].copy_from_slice(&0x0001_0000u32.to_be_bytes());
    tkhd[68..72].copy_from_slice(&0x4000_0000u32.to_be_bytes());
    let tkhd_box = full_box(b"tkhd", 0, 3, &tkhd);

    // mdhd.duration = 0 is what caused rodio 0.21 to clamp every seek to 0:00.
    let mut mdhd = vec![0u8; 20];
    mdhd[8..12].copy_from_slice(&timescale.to_be_bytes());
    mdhd[12..16].copy_from_slice(&0u32.to_be_bytes());
    let mdhd_box = full_box(b"mdhd", 0, 0, &mdhd);

    let mut hdlr = vec![0u8; 21];
    hdlr[4..8].copy_from_slice(b"soun");
    let hdlr_box = full_box(b"hdlr", 0, 0, &hdlr);

    let esds_payload: [u8; 27] = [
        0x03, 0x19, 0x00, 0x01, 0x00, // ES_Descriptor (len 25)
        0x04, 0x11, 0x40, 0x15, 0x00, 0x00, 0x00, 0x00, 0x01, 0xf4, 0x00, 0x00, 0x01, 0xf4,
        0x00, // DecoderConfigDescriptor (len 17)
        0x05, 0x02, 0x11, 0x90, // AudioSpecificConfig: AAC-LC 48kHz stereo
        0x06, 0x01, 0x02, // SLConfigDescriptor
    ];
    let esds_box = full_box(b"esds", 0, 0, &esds_payload);
    let mut mp4a = vec![0u8; 28];
    mp4a[6..8].copy_from_slice(&1u16.to_be_bytes());
    mp4a[16..18].copy_from_slice(&2u16.to_be_bytes());
    mp4a[18..20].copy_from_slice(&16u16.to_be_bytes());
    mp4a[24..28].copy_from_slice(&(timescale << 16).to_be_bytes());
    mp4a.extend_from_slice(&esds_box);
    let mp4a_box = mp4_box(b"mp4a", &mp4a);

    let mut stsd = Vec::new();
    stsd.extend_from_slice(&1u32.to_be_bytes());
    stsd.extend_from_slice(&mp4a_box);
    let stsd_box = full_box(b"stsd", 0, 0, &stsd);
    let empty_tbl = |tag: &[u8; 4]| full_box(tag, 0, 0, &0u32.to_be_bytes());
    let mut stbl = Vec::new();
    stbl.extend_from_slice(&stsd_box);
    stbl.extend_from_slice(&empty_tbl(b"stts"));
    stbl.extend_from_slice(&empty_tbl(b"stsc"));
    stbl.extend_from_slice(&full_box(b"stsz", 0, 0, &[0u8; 8]));
    stbl.extend_from_slice(&empty_tbl(b"stco"));
    let stbl_box = mp4_box(b"stbl", &stbl);
    let minf_box = mp4_box(b"minf", &stbl_box);

    let mut mdia = Vec::new();
    mdia.extend_from_slice(&mdhd_box);
    mdia.extend_from_slice(&hdlr_box);
    mdia.extend_from_slice(&minf_box);
    let mdia_box = mp4_box(b"mdia", &mdia);

    let mut trak = Vec::new();
    trak.extend_from_slice(&tkhd_box);
    trak.extend_from_slice(&mdia_box);
    let trak_box = mp4_box(b"trak", &trak);

    let mut trex = Vec::new();
    trex.extend_from_slice(&1u32.to_be_bytes());
    trex.extend_from_slice(&1u32.to_be_bytes());
    trex.extend_from_slice(&1024u32.to_be_bytes());
    trex.extend_from_slice(&4u32.to_be_bytes());
    trex.extend_from_slice(&0u32.to_be_bytes());
    let mvex_box = mp4_box(b"mvex", &full_box(b"trex", 0, 0, &trex));

    let mut moov = Vec::new();
    moov.extend_from_slice(&mvhd_box);
    moov.extend_from_slice(&trak_box);
    moov.extend_from_slice(&mvex_box);
    let moov_box = mp4_box(b"moov", &moov);

    let mut file = Vec::new();
    file.extend_from_slice(&ftyp_box);
    file.extend_from_slice(&moov_box);

    for seq in 0u32..3 {
        let mfhd_box = full_box(b"mfhd", 0, 0, &(seq + 1).to_be_bytes());
        let tfhd_box = full_box(b"tfhd", 0, 0x02_0000, &1u32.to_be_bytes());
        let base_time = u64::from(seq) * u64::from(timescale);
        let tfdt_box = full_box(b"tfdt", 1, 0, &base_time.to_be_bytes());
        let sample_count = 47u32;
        let sample_dur = 1024u32;
        let sample_size = 4u32;
        let mut trun_payload = Vec::new();
        trun_payload.extend_from_slice(&sample_count.to_be_bytes());
        let offset_pos = trun_payload.len();
        trun_payload.extend_from_slice(&0i32.to_be_bytes());
        for _ in 0..sample_count {
            trun_payload.extend_from_slice(&sample_dur.to_be_bytes());
            trun_payload.extend_from_slice(&sample_size.to_be_bytes());
        }
        let dummy_trun = full_box(b"trun", 0, 0x00_0301, &trun_payload);
        let moof_size =
            8 + mfhd_box.len() + 8 + tfhd_box.len() + tfdt_box.len() + dummy_trun.len();
        let data_offset = (moof_size + 8) as i32;
        trun_payload[offset_pos..offset_pos + 4].copy_from_slice(&data_offset.to_be_bytes());
        let trun_box = full_box(b"trun", 0, 0x00_0301, &trun_payload);

        let mut traf = Vec::new();
        traf.extend_from_slice(&tfhd_box);
        traf.extend_from_slice(&tfdt_box);
        traf.extend_from_slice(&trun_box);
        let traf_box = mp4_box(b"traf", &traf);

        let mut moof = Vec::new();
        moof.extend_from_slice(&mfhd_box);
        moof.extend_from_slice(&traf_box);
        let moof_box = mp4_box(b"moof", &moof);

        let mdat_payload = vec![0u8; (sample_count * sample_size) as usize];
        let mdat_box = mp4_box(b"mdat", &mdat_payload);

        file.extend_from_slice(&moof_box);
        file.extend_from_slice(&mdat_box);
    }
    file
}

#[test]
fn fmp4_with_zero_mdhd_duration_seeks_to_target_instead_of_zero() {
    let data = build_minimal_fmp4();
    let mut decoder = AudioDecoder::open(MemSource(Cursor::new(data)))
        .expect("minimal fMP4 should probe and open");
    assert_eq!(decoder.total_duration(), None);

    let landed = match decoder.seek(1.5).expect("seek should succeed") {
        SeekOutcome::Position(pos) => pos,
        SeekOutcome::EndOfStream => panic!("1.5s should be inside 3s fMP4"),
    };
    assert!(
        (landed - 1.5).abs() < 0.05,
        "expected seek near 1.5s, got {landed}s"
    );
}
