; =============================================================================
; QoL Patch 4: Quick Item Switch with L / R (ALTTP USA v1.0)
; =============================================================================
; Hooks active Dungeon ($02:88EC) and Overworld ($02:A54D) button checks
; right after the game confirms Link is not frozen/in-cutscene/transitioning.
;   R ($F6 & #$10): Cycle forward to next owned Y-item (and through bottles 1-4)
;   L ($F6 & #$20): Cycle backward to previous owned Y-item (and bottles 4-1)
; Refreshes equipped behavior ($0303), HUD icon tilemap & VRAM via $0D:DB7F.
; =============================================================================

assert_orig $02:88EC, $A5, $F4, $29, $10
assert_orig $02:A54D, $A5, $F4, $29, $10

; Hook Dungeon normal gameplay input handler
org $02:88EC
    .mx8
    JSL QuickItemSwitch_Hook

; Hook Overworld normal gameplay input handler
org $02:A54D
    .mx8
    JSL QuickItemSwitch_Hook

; =============================================================================
; Expanded Bank $20 Routine ($20:9500)
; Entry/Exit: M=8, X=8; exits with A = ($F4 & #$10) and Z flag set accordingly.
; =============================================================================
org $20:9500

QuickItemSwitch_Hook:
    .mx8
    LDA $F6             ; Newly pressed extended buttons: $20=L, $10=R
    AND #$30
    BNE .has_lr         ; L or R pressed -> run switcher
.exit_fast:
    LDA $F4             ; Replaced vanilla instructions ($02:88EC / $02:A54D)
    AND #$10
    RTL

.has_lr:
    ; Require at least one equipped Y-item ($0202 != 0)
    LDX $0202
    BEQ .exit_fast

    PHP
    PHB
    PHX
    PHY
    SEP #$30

    STA $00             ; $00 = button mask ($20=L, $10=R)
    STX $01             ; $01 = original $0202
    LDA $7EF34F
    STA $02             ; $02 = original selected bottle (1..4)

    LDA $00
    BIT #$10            ; R pressed? (Cycle Next)
    BNE .do_next

; --- L Pressed: Cycle Previous ---
.do_prev:
    LDA $0202
    CMP #$10            ; Currently on Bottle slot?
    BNE .prev_item_loop_init
    ; Try previous owned bottle (curBottle-1 down to 1)
    LDA $7EF34F
    BEQ .prev_item_loop_init
    CMP #$05
    BCS .prev_item_loop_init
    TAX
.prev_bottle_scan:
    DEX
    BEQ .prev_item_loop_init
    LDA $7EF35B,X       ; $7EF35C..$7EF35F (1-indexed via $7EF35B,X)
    BEQ .prev_bottle_scan
    TXA
    STA $7EF34F
    BRL .apply_switch

.prev_item_loop_init:
    LDY #$14            ; Guard: max 20 slots
.prev_item_loop:
    LDA $0202
    DEC A
    BNE .prev_no_wrap
    LDA #$14
.prev_no_wrap:
    STA $0202
    CMP #$10            ; Entered Bottle slot going backward?
    BNE .prev_check_owned
    ; Find highest owned bottle (4 down to 1)
    LDX #$04
.prev_find_last_bottle:
    LDA $7EF35B,X
    BNE .prev_bottle_found
    DEX
    BNE .prev_find_last_bottle
    BRA .prev_next_iter
.prev_bottle_found:
    TXA
    STA $7EF34F
    BRL .apply_switch

.prev_check_owned:
    TAX
    LDA $7EF33F,X       ; Check inventory ownership ($7EF340..$7EF353)
    BNE .prev_go_apply
.prev_next_iter:
    DEY
    BNE .prev_item_loop
    BRL .restore_exit
.prev_go_apply:
    BRL .apply_switch

; --- R Pressed: Cycle Next ---
.do_next:
    LDA $0202
    CMP #$10            ; Currently on Bottle slot?
    BNE .next_item_loop_init
    ; Try next owned bottle (curBottle+1 up to 4)
    LDA $7EF34F
    BEQ .next_item_loop_init
    CMP #$05
    BCS .next_item_loop_init
    TAX
.next_bottle_scan:
    INX
    CPX #$05
    BCS .next_item_loop_init
    LDA $7EF35B,X
    BEQ .next_bottle_scan
    TXA
    STA $7EF34F
    BRL .apply_switch

.next_item_loop_init:
    LDY #$14            ; Guard: max 20 slots
.next_item_loop:
    LDA $0202
    INC A
    CMP #$15
    BCC .next_no_wrap
    LDA #$01
.next_no_wrap:
    STA $0202
    CMP #$10            ; Entered Bottle slot going forward?
    BNE .next_check_owned
    ; Find first owned bottle (1 up to 4)
    LDX #$01
.next_find_first_bottle:
    LDA $7EF35B,X
    BNE .next_bottle_found
    INX
    CPX #$05
    BCC .next_find_first_bottle
    BRA .next_next_iter
.next_bottle_found:
    TXA
    STA $7EF34F
    BRL .apply_switch

.next_check_owned:
    TAX
    LDA $7EF33F,X
    BNE .apply_switch
.next_next_iter:
    DEY
    BNE .next_item_loop
    BRA .restore_exit

; --- Apply change if equipped item or bottle actually changed ---
.apply_switch:
    LDA $0202
    CMP $01
    BNE .changed
    LDA $7EF34F
    CMP $02
    BEQ .restore_exit   ; Only 1 item owned -> no change

.changed:
    JSL $0DDB7F         ; HUD_RebuildLong: updates $0303, HUD icon tilemap & schedules NMI DMA ($16)
    LDA #$20            ; Menu cursor tick SFX
    STA $012F

.restore_exit:
    PLY
    PLX
    PLB
    PLP
    LDA $F4             ; Replaced vanilla instructions ($02:88EC / $02:A54D)
    AND #$10
    RTL
