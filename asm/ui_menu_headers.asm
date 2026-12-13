; =============================================================================
; UI Menu Headers Patch (ALTTP USA v1.0)
; =============================================================================
; Translates the two border-embedded Pause Menu headers drawn by Bank $0D code:
;   $0D:E46C: "ITEM" (2 tiles at $1146-$1148) -> "ESYA" (4 tiles at $1146-$114C)
;   $0D:E7A8: "DO"   (2 tiles at $1546-$1548) -> "YAP"  (3 tiles at $1546-$154A)
; =============================================================================

assert_orig $0D:E46C, $A9, $6E, $24, $8D, $46, $11, $A9, $6F, $24, $8D, $48, $11
assert_orig $0D:E7A8, $A9, $82, $24, $8D, $46, $15, $A9, $83, $24, $8D, $48, $15

; Hook ITEM box top border title ($0D:E46C, M=16, X=16)
org $0D:E46C
    .mx16
    JSL DrawMenuTitle_ESYA
    NOP
    NOP
    NOP
    NOP
    NOP
    NOP
    NOP
    NOP

; Hook DO box top border title ($0D:E7A8, M=16, X=16)
org $0D:E7A8
    .mx16
    JSL DrawMenuTitle_YAP
    NOP
    NOP
    NOP
    NOP
    NOP
    NOP
    NOP
    NOP

; =============================================================================
; Expanded Bank $20 Routines ($20:9700)
; =============================================================================
org $20:9700

DrawMenuTitle_ESYA:
    .mx16
    LDA #$2554          ; E
    STA $1146
    LDA #$2562          ; S
    STA $1148
    LDA #$2568          ; Y
    STA $114A
    LDA #$2550          ; A
    STA $114C
    RTL

DrawMenuTitle_YAP:
    .mx16
    LDA #$2568          ; Y
    STA $1546
    LDA #$2550          ; A
    STA $1548
    LDA #$255F          ; P
    STA $154A
    RTL
