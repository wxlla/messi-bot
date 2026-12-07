# Messi Bot

Bot de Discord usando `discord.js` 14.28.1. O comando `!cl @usuário` ou `!cl ID` é prefix-only e executa silenciosamente uma limpeza das mensagens recentes do usuário nos canais de texto e threads. Ele não é registrado como Slash Command.

O uso de `!cl` apaga a mensagem de invocação. O executor deve ser o dono do servidor ou possuir pelo menos um cargo atribuído, além de `@everyone`, com alguma permissão ativa. Para cada canal/thread acessível, são examinadas até 200 mensagens recentes; mensagens com menos de 14 dias são removidas em lote quando possível e as mais antigas são excluídas individualmente.

O comando é destrutivo. O bot precisa de permissões de leitura do histórico e gerenciamento de mensagens nos canais aplicáveis; falhas são registradas apenas no console e não geram resposta no Discord.
