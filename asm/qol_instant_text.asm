; =============================================================================
; QoL Patch 2: Instant Text (ALTTP USA v1.0)
; =============================================================================
; Vanilla dialogue character drawer at $0E:CA6C checks delay counter $1CD5:
;   0 -> $CA99 (draw entire line immediately in 1 frame)
;   1 -> $CAB8 (draw 1 char and reset delay from $1CD6)
;   2 -> $CCF9 (decrement delay and wait)
; Jumping straight to $CA99 makes every dialogue line render instantly while
; preserving all {WAIT}, {WAITKEY}, {SCROLL}, and {CHOOSE} control codes.
; =============================================================================

assert_orig $0E:CA6C, $AD, $D5, $1C, $C9, $02, $90, $02

org $0E:CA6C
    .mx8
    JMP $CA99
