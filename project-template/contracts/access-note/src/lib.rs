#![no_std]
#![feature(alloc_error_handler)]

extern crate alloc;

use miden::*;

use crate::bindings::miden::burny_wallet::burny_wallet;

#[note]
struct AccessNote;

#[note]
impl AccessNote {
    /// Note inputs layout:
    /// [0]: op_code
    ///   6 = revoke
    ///   7 = assign → [1]: new_owner_prefix, [2]: new_owner_suffix
    #[note_script]
    fn run(self, _arg: Word) {
        let inputs = active_note::get_inputs();
        let sender = active_note::get_sender();
        let op_code = inputs[0].as_u64();

        if op_code == 6 {
            burny_wallet::revoke(sender.prefix, sender.suffix);
        } else if op_code == 7 {
            burny_wallet::assign(sender.prefix, sender.suffix, inputs[1], inputs[2]);
        }
    }
}
