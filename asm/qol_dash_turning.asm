; =============================================================================
; QoL Patch 3: Pegasus Boots Dash Turning (ALTTP USA v1.0)
; =============================================================================
; Vanilla dash loop ($07:9114..$07:9137) brakes Link ($5D = #$12) whenever
; any D-pad direction other than current dash direction is held.
; This hook allows instant 90-degree turning with perpendicular D-pad input
; (including diagonal roll-over), while keeping opposite-direction braking.
; =============================================================================

assert_orig $07:9114, $A5, $2F, $4A, $AA, $BD, $61, $8F, $85, $00
assert_orig $07:911D, $A5, $F0, $29, $0F, $F0, $15, $C5, $00, $F0, $11

org $07:911D
    .mx8
    JSL DashTurning_Check
    BCC $9138           ; Carry clear = continue dashing (straight or turned)
    NOP                 ; Carry set   = fall through to $07:9127 (brake)
    NOP
    NOP
    NOP

; =============================================================================
; Expanded Bank $20 Routine ($20:9400)
; Entry: M=8, X=8, $00 = current dir bitmask (08=U, 04=D, 02=L, 01=R), X = $2F >> 1 (0..3)
; Exit:  Carry clear = keep dashing ($2F and $0340 updated on turn)
;        Carry set   = brake/stop dashing
; =============================================================================
org $20:9400

DashTurning_Check:
    .mx8
    LDA $F0             ; Held D-pad (bit3=U, bit2=D, bit1=L, bit0=R)
    AND #$0F
    BEQ .keep_dash      ; Nothing held -> keep going straight
    CMP $00
    BEQ .keep_dash      ; Only current direction held -> keep going straight

    STA $01             ; Save held D-pad mask in scratch $01
    ; Check opposite direction bit (0->04, 1->08, 2->01, 3->02)
    LDA.l DashOppMask,X
    AND $01
    BNE .brake          ; Opposite pressed -> allow intentional brake

    ; Mask out current direction bit so diagonal rolls turn cleanly
    LDA $00
    EOR #$FF
    AND $01
    BEQ .keep_dash

    ; Determine new perpendicular direction ($2F = 0:U, 2:D, 4:L, 6:R; $0340 = mask)
    BIT #$08            ; Up?
    BNE .turn_up
    BIT #$04            ; Down?
    BNE .turn_down
    BIT #$02            ; Left?
    BNE .turn_left

.turn_right:
    LDA #$06
    STA $2F
    LDA #$01
    STA $0340
    BRA .keep_dash

.turn_up:
    LDA #$00
    STA $2F
    LDA #$08
    STA $0340
    BRA .keep_dash

.turn_down:
    LDA #$02
    STA $2F
    LDA #$04
    STA $0340
    BRA .keep_dash

.turn_left:
    LDA #$04
    STA $2F
    LDA #$02
    STA $0340

.keep_dash:
    CLC
    RTL

.brake:
    SEC
    RTL

; Opposite D-pad bitmask for X = $2F >> 1 (0=Up, 1=Down, 2=Left, 3=Right)
; Note: Assembled at $20:94xx; accessed via 24-bit long,X since DBR=$07!
DashOppMask:
    db $04, $08, $01, $02
