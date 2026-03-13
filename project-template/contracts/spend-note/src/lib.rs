#![no_std]
#![feature(alloc_error_handler)]

extern crate alloc;

use miden::*;

use crate::bindings::miden::burny_wallet::burny_wallet;

#[note]
struct SpendNote;

#[note]
impl SpendNote {
    /// Note inputs layout:
    /// [0]: amount
    /// [1]: recipient_prefix
    /// [2]: recipient_suffix
    /// [3]: serial_num[0]
    /// [4]: serial_num[1]
    /// [5]: serial_num[2]
    /// [6]: serial_num[3]
    /// [7]: tag
    /// [8]: note_type
    #[note_script]
    fn run(self, _arg: Word) {
        let inputs = active_note::get_inputs();
        let sender = active_note::get_sender();

        let amount = inputs[0];
        let recipient_prefix = inputs[1];
        let recipient_suffix = inputs[2];
        let serial_num = Word::from([inputs[3], inputs[4], inputs[5], inputs[6]]);
        let tag = inputs[7];
        let note_type = inputs[8];

        burny_wallet::spend(
            sender.prefix,
            sender.suffix,
            amount,
            recipient_prefix,
            recipient_suffix,
            serial_num,
            tag,
            note_type,
        );
    }
}
