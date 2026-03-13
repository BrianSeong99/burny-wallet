#![no_std]
#![feature(alloc_error_handler)]

extern crate alloc;

use miden::*;

use crate::bindings::miden::burny_wallet::burny_wallet;

#[note]
struct AdjustNote;

#[note]
impl AdjustNote {
    /// Note inputs layout:
    /// [0]: op_code
    ///   4 = adjust_limits → [1]: per_tx, [2]: daily, [3]: total
    ///   5 = reset_daily
    #[note_script]
    fn run(self, _arg: Word) {
        let inputs = active_note::get_inputs();
        let sender = active_note::get_sender();
        let op_code = inputs[0].as_u64();

        if op_code == 4 {
            burny_wallet::adjust_limits(sender.prefix, sender.suffix, inputs[1], inputs[2], inputs[3]);
        } else if op_code == 5 {
            burny_wallet::reset_daily(sender.prefix, sender.suffix);
        }
    }
}
