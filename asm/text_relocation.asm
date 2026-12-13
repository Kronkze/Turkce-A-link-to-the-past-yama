; =============================================================================
; ALTTP (USA v1.0) - Dialogue Pointer Relocation & Turkish VWF Font Engine
; =============================================================================
; Memory Map (Expanded 2MB LoROM):
;   $20:8000 - Relocated 8x16 2bpp dialogue font (slots $00-$65 vanilla, $66-$71 Turkish)
;   $20:9000 - Relocated VWF pixel width table ($00-$71)
;   $20:9100 - This engine code
;   $20:A000 - 24-bit dialogue pointer table (398 entries x 3 bytes = 1194 bytes)
;   $21:8000+ - Relocated dialogue text data (banks $21-$2F)
; =============================================================================

; 1. Verify vanilla bytes before hooking
assert_orig $0E:D3EB, $8B, $4B, $AB, $A9, $1C
assert_orig $0E:C50B, $B7, $04, $30, $21, $C9, $67, $B0, $0E
assert_orig $0E:C9E0, $BF, $00, $12, $7F, $29, $7F, $00
assert_orig $0E:CB85, $BF, $00, $12, $7F, $E2, $10, $A8, $B9, $DF, $CA
assert_orig $0E:CBB7, $A0, $0E, $84, $0F

; 2. Replace boot-time dialogue pointer scanner ($0E:D3EB) with fast MVN copy
;    Copies prebuilt 24-bit pointer table from $20:A000 -> WRAM $7F:71C0
org $0E:D3EB
    .mx8
    PHB
    REP #$30
    LDA #$04A9          ; Copy 1194 bytes (398 pointers x 3 bytes)
    LDX #$A000          ; Source offset in Bank $20
    LDY #$71C0          ; Destination offset in Bank $7F
    MVN $7F, $20        ; dstBank=$7F, srcBank=$20
    SEP #$30
    PLB
    RTL

; 3. Hook dialogue unpacker ($0E:C50B) to accept Turkish bytes $E9-$F4 as printable
org $0E:C50B
    .m8
    .x16
    JML Unpack_CheckChar
    NOP
    NOP
    NOP
    NOP

; 4. Hook dialogue renderer command dispatcher ($0E:C9E0) to preserve bit 7 for $E9-$F4
org $0E:C9E0
    .mx16
    JML Dispatch_CheckChar

; 5. Hook VWF character & width lookup ($0E:CB85) to map $E9-$F4 -> slots $66-$71
org $0E:CB85
    .m8
    .x16
    JSL VWF_GetCharAndWidth
    NOP
    NOP
    NOP
    NOP
    NOP
    NOP

; 6. Point dialogue font bank pointer ($0E:CBB7) to relocated font in Bank $20 ($20:8000)
org $0E:CBB7
    .m16
    .x8
    LDY #$20
    STY $0F

; =============================================================================
; Expanded Bank $20 Routines ($20:9100)
; =============================================================================
org $20:9100

Unpack_CheckChar:
    .m8
    .x16
    LDA [$04],Y
    CMP #$E9            ; $E9-$F4 = Turkish printable chars
    BCS .is_char
    CMP #$80            ; $80-$E8 = Dictionary tokens
    BCS .is_dict
    CMP #$67            ; $67-$7F = Control codes
    BCS .is_ctrl
.is_char:
    JML $0E:C513        ; Store directly into $7F1200,X
.is_ctrl:
    JML $0E:C521        ; Process control code
.is_dict:
    JML $0E:C530        ; Expand dictionary token

Dispatch_CheckChar:
    .mx16
    LDA $7F1200,X
    AND #$00FF          ; Keep full 8-bit char value (do not mask bit 7)
    CMP #$00E9          ; Turkish char ($E9-$F4)?
    BCS .draw_char
    SEC
    SBC #$0066
    BPL .is_cmd
.draw_char:
    LDA #$0000          ; Command 0 = Draw printable character
.is_cmd:
    JML $0E:C9F0        ; Return to SEP #$30; JSR $C9FD

VWF_GetCharAndWidth:
    .m8
    .x16
    LDA $7F1200,X       ; Load unpacked character byte
    SEP #$10            ; Match original X=8-bit state
    CMP #$E9            ; Turkish char ($E9-$F4)?
    BCC .normal
    SEC
    SBC #$83            ; Map $E9..$F4 -> Font slots $66..$71
.normal:
    TAY                 ; Y = glyph slot ($00..$71) for tile address calc
    TAX                 ; X = glyph slot ($00..$71) for long,X lookup (high byte of X is 0)
    LDA $209000,X       ; Read VWF pixel width from Bank $20 width table
    RTL
