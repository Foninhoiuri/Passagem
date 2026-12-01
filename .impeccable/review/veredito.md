APROVADO

Revisão independente da 0.4.1, 01/12/2026 (resumo fiel): sem bloqueador. Contagem conferida em 4.000 jogos aleatórios contra gabarito byte a byte, nenhuma cópia acima do limite; integridade em 127 downloads com 153 quedas. Segurança, travamento de aba e corrupção passaram nas rodadas anteriores.
Melhorias, nenhuma segura a publicação:
M1. A junção acima de 2.000 trechos conta demais: juntar pelo menor e somar o descartado em s.lost.
M2. Queda no último 1% (até 64 KB) com recomeço do zero é recusada: aceitar um recomeço de quem ainda tem a vaga.
M3. Quem já tem a vaga baixa de novo depois de cheio: não zerar ranges quando full(s).
M4. Pedidos simultâneos do mesmo link com limite 1: só faixas que não se sobrepõem.
M5. Quase inteiro não conta; se quiser fechar, teto de bytes por streaming.
