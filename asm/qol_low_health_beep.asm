; =============================================================================
; QoL Patch 1: Disable Low Health Beep (ALTTP USA v1.0)
; =============================================================================
; Vanilla routine at $0D:DC88 compares current health ($7EF36D) against low-
; health threshold table ($DB60,X). If below threshold, it plays SFX #$2B to
; $012E every 32 frames. Changing BCS $DCA8 -> BRA $DCA8 disables only the
; warning beep while preserving all other HUD/heart refill logic & sounds.
; =============================================================================

assert_orig $0D:DC8C, $DD, $60, $DB, $B0, $17
assert_orig $0D:DCA0, $A9, $2B, $8D, $2E, $01

org $0D:DC8F
    .mx8
    BRA $DCA8
