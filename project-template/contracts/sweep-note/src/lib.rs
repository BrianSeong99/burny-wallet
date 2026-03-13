#![no_std]
#![feature(alloc_error_handler)]

extern crate alloc;

use miden::*;

use crate::bindings::miden::burny_wallet::burny_wallet;

#[note]
struct SweepNote;

#[note]
impl SweepNote {
    /// Note inputs layout:
    /// [0..4]: serial_num (4 felts)
    /// [4]: tag
    /// [5]: note_type
    #[note_script]
    fn run(self, _arg: Word) {
        let inputs = active_note::get_inputs();
        let sender = active_note::get_sender();
        let serial_num = Word::from([inputs[0], inputs[1], inputs[2], inputs[3]]);
        burny_wallet::sweep(sender.prefix, sender.suffix, serial_num, inputs[4], inputs[5]);
    }
}
