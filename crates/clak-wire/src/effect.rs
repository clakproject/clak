//! What a program says one of its commands does to the user's things. A claim, never a
//! guarantee: it helps the user judge a command, and approves nothing.

/// A declared effect. No effect means unknown: the program didn't say.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Effect {
    /// It only reads.
    ReadOnly,
    /// It can delete or overwrite.
    Destructive,
}

impl Effect {
    pub fn as_str(self) -> &'static str {
        match self {
            Effect::ReadOnly => "read-only",
            Effect::Destructive => "destructive",
        }
    }

    pub fn parse(text: &str) -> Option<Effect> {
        match text {
            "read-only" => Some(Effect::ReadOnly),
            "destructive" => Some(Effect::Destructive),
            _ => None,
        }
    }
}
