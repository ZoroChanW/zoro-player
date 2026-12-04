//! ReplayGain tags (track / album gain in dB, track / album peak) read lazily per track.

use lofty::prelude::*;
use lofty::probe::Probe;
use lofty::tag::ItemKey;
use serde::Serialize;
use std::path::Path;

#[derive(Serialize, Default, Debug, PartialEq)]
pub struct Gain {
    pub track_gain: Option<f64>,
    pub album_gain: Option<f64>,
    pub track_peak: Option<f64>,
    pub album_peak: Option<f64>,
}

/// "-6.50 dB", "+3.2dB", "-6.5" → dB.
pub fn parse_db(s: &str) -> Option<f64> {
    let t = s.trim().trim_end_matches(|c: char| c.is_alphabetic()).trim().replace(',', ".");
    t.parse::<f64>().ok().filter(|v| v.is_finite() && v.abs() < 60.0)
}

fn parse_peak(s: &str) -> Option<f64> {
    s.trim().replace(',', ".").parse::<f64>().ok().filter(|v| v.is_finite() && *v > 0.0)
}

pub fn read(path: &Path) -> Gain {
    let Some(file) = Probe::open(path).ok().and_then(|p| p.read().ok()) else { return Gain::default() };
    let mut g = Gain::default();
    for tag in file.tags() {
        let get = |k: &ItemKey| tag.get_string(k).map(str::to_string);
        g.track_gain = g.track_gain.or_else(|| get(&ItemKey::ReplayGainTrackGain).and_then(|s| parse_db(&s)));
        g.album_gain = g.album_gain.or_else(|| get(&ItemKey::ReplayGainAlbumGain).and_then(|s| parse_db(&s)));
        g.track_peak = g.track_peak.or_else(|| get(&ItemKey::ReplayGainTrackPeak).and_then(|s| parse_peak(&s)));
        g.album_peak = g.album_peak.or_else(|| get(&ItemKey::ReplayGainAlbumPeak).and_then(|s| parse_peak(&s)));
    }
    g
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn parses() {
        assert_eq!(parse_db("-6.50 dB"), Some(-6.5));
        assert_eq!(parse_db("+3.2dB"), Some(3.2));
        assert_eq!(parse_db("-6,5"), Some(-6.5));
        assert_eq!(parse_db("abc"), None);
        assert_eq!(parse_db("999 dB"), None);
        assert_eq!(parse_peak("0.98"), Some(0.98));
    }
}
