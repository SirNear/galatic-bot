const {
    ModalBuilder,
    EmbedBuilder,
    TextInputBuilder,
    TextInputStyle,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    LabelBuilder,
    StringSelectMenuBuilder,
    StringSelectMenuOptionBuilder,
} = require('discord.js');
const { google } = require("googleapis");
const { logOperacao } = require("../api/APARENCIA/logAparencia.js");

const CATEGORIAS_VERSO = [
    { label: 'Poder', description: 'Para quem quer extrair a mecânica mágica/física.', value: '[Poder]' },
    { label: 'Lore', description: 'Mitologia, deuses, geopolítica.', value: '[Lore]' },
    { label: 'Biologia', description: 'Bestiário, ecossistemas, raças.', value: '[Biologia]' },
    { label: 'Itens', description: 'Armas, tecnologia, mechas.', value: '[Itens]' },
    { label: 'Aparências', description: 'Somente aparências do verso.', value: '[Aparências]' },
    { label: 'Domínio Total', description: 'Registro completo do Universo (ativa trava de tokens).', value: '[Domínio Total]' },
];

const CATEGORIAS_VALIDAS = new Set(CATEGORIAS_VERSO.map(c => c.value));

function parseVersoUso(usoRaw) {
    const uso = String(usoRaw || '').trim();
    if (!uso || uso.toLowerCase().includes('[domínio total] - antigo')) {
        return { categoriaAtual: null, especificacaoAtual: '' };
    }
    const match = uso.match(/^(\[[^\]]+\])\s*-\s*(.*)$/);
    if (match && CATEGORIAS_VALIDAS.has(match[1])) {
        const esp = match[2]?.trim() || '';
        return {
            categoriaAtual: match[1],
            especificacaoAtual: esp.toLowerCase() === 'undefined' ? '' : esp,
        };
    }
    return { categoriaAtual: null, especificacaoAtual: uso };
}

async function handleAppearanceInteraction(interaction, client) {
    const auth = new google.auth.GoogleAuth({
        credentials: JSON.parse(process.env.GOOGLE_CREDENTIALS || '{}'),
        scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });
    const sheets = google.sheets({ version: "v4", auth });
    const spreadsheetId = process.env.SPREADSHEET_ID || "17L8NZsgH5_tjPhj4eIZogbeteYN54WG8Ex1dpXV3aCo";

    if (interaction.isButton()) {
        if (interaction.customId.startsWith('edit_appearance_') || interaction.customId.startsWith('delete_appearance_')) {
            const parts = interaction.customId.split('_');
            const appearanceAction = parts[0];
            const rowIndex = parseInt(parts[parts.length - 1], 10);

            if (isNaN(rowIndex)) {
                console.error("Erro: rowIndex inválido ao processar aparência. CustomID:", interaction.customId);
                return interaction.reply({ content: '❌ Ocorreu um erro ao processar esta ação (ID de linha inválido).' });
            }

            const res = await sheets.spreadsheets.values.get({ spreadsheetId, range: `INDIVIDUAIS!A${rowIndex}:D${rowIndex}` });
            const rowData = res.data.values?.[0];
            if (!rowData) return interaction.reply({ content: '❌ Não foi possível encontrar os dados desta aparência. Pode ter sido movida ou excluída.' });

            const [aparencia, universo] = rowData;

            if (appearanceAction === 'edit') {
                const modal = new ModalBuilder().setCustomId(`modal_edit_appearance_${rowIndex}`).setTitle('Editar Aparência');
                const nomeInput = new TextInputBuilder().setCustomId('edit_ap_nome').setLabel("Nome da Aparência").setStyle(TextInputStyle.Short).setValue(aparencia || '').setRequired(true);
                const universoInput = new TextInputBuilder().setCustomId('edit_ap_universo').setLabel("Universo de Origem").setStyle(TextInputStyle.Short).setValue(universo || '').setRequired(true);
                const personagemInput = new TextInputBuilder().setCustomId('edit_ap_personagem').setLabel("Personagem do RPG").setStyle(TextInputStyle.Short).setValue(rowData[2] || '').setRequired(true);
                modal.addComponents(new ActionRowBuilder().addComponents(nomeInput), new ActionRowBuilder().addComponents(universoInput), new ActionRowBuilder().addComponents(personagemInput));
                await interaction.showModal(modal);
            } else if (appearanceAction === 'delete') {
                const confirmRow = new ActionRowBuilder().addComponents(
                    new ButtonBuilder().setCustomId(`confirm_delete_ap_${rowIndex}`).setLabel('Sim, liberar aparência').setStyle(ButtonStyle.Danger),
                    new ButtonBuilder().setCustomId('cancel_delete_ap').setLabel('Cancelar').setStyle(ButtonStyle.Secondary)
                );
                await interaction.reply({ content: `Tem certeza que deseja liberar a aparência **${aparencia}** do universo **${universo}**? Esta ação não pode ser desfeita.`, components: [confirmRow] });
            }
        }

        if (interaction.customId.startsWith('edit_verso_')) {
            const rowIndex = parseInt(interaction.customId.split('_')[2], 10);
            if (isNaN(rowIndex)) {
                return interaction.reply({ content: '❌ Ocorreu um erro ao processar esta ação (ID de linha inválido).', flags: 64 });
            }

            const res = await sheets.spreadsheets.values.get({ spreadsheetId, range: `UNIVERSO!A${rowIndex}:C${rowIndex}` });
            const rowData = res.data.values?.[0];
            if (!rowData || !rowData[0]) {
                return interaction.reply({ content: '❌ Não foi possível encontrar os dados deste verso. Pode ter sido movido ou excluído.', flags: 64 });
            }

            const [universo, uso] = rowData;
            const { categoriaAtual, especificacaoAtual } = parseVersoUso(uso);

            const modal = new ModalBuilder()
                .setCustomId(`modal_edit_verso_${rowIndex}`)
                .setTitle('Editar Verso');

            const nomeInput = new TextInputBuilder()
                .setCustomId('edit_verso_nome')
                .setStyle(TextInputStyle.Short)
                .setValue(String(universo || '').substring(0, 100))
                .setRequired(true);

            const selectCategoria = new StringSelectMenuBuilder()
                .setCustomId('edit_verso_categoria')
                .setPlaceholder('Selecione a categoria modular')
                .addOptions(
                    CATEGORIAS_VERSO.map(cat => {
                        const opt = new StringSelectMenuOptionBuilder()
                            .setLabel(cat.label)
                            .setDescription(cat.description)
                            .setValue(cat.value);
                        if (categoriaAtual && cat.value === categoriaAtual) {
                            opt.setDefault(true);
                        }
                        return opt;
                    })
                );

            const especificacaoInput = new TextInputBuilder()
                .setCustomId('edit_verso_especificacao')
                .setStyle(TextInputStyle.Paragraph)
                .setPlaceholder('Descreva exatamente o que vai reter (Ex: Dobra de Fogo, Apenas aparências...)')
                .setRequired(true)
                .setMaxLength(300);
            if (especificacaoAtual) {
                especificacaoInput.setValue(especificacaoAtual.substring(0, 300));
            }

            modal.addLabelComponents(
                new LabelBuilder()
                    .setLabel('Nome do Verso / Universo')
                    .setTextInputComponent(nomeInput),
                new LabelBuilder()
                    .setLabel('Categoria Modular')
                    .setStringSelectMenuComponent(selectCategoria),
                new LabelBuilder()
                    .setLabel('Especificação do Uso')
                    .setTextInputComponent(especificacaoInput)
            );

            return interaction.showModal(modal);
        }

        if (interaction.customId.startsWith('delete_verso_')) {
            const rowIndex = parseInt(interaction.customId.split('_')[2], 10);
            if (isNaN(rowIndex)) {
                return interaction.reply({ content: '❌ Ocorreu um erro ao processar esta ação (ID de linha inválido).', ephemeral: true });
            }

            const res = await sheets.spreadsheets.values.get({ spreadsheetId, range: `UNIVERSO!A${rowIndex}:C${rowIndex}` });
            const rowData = res.data.values?.[0];
            if (!rowData) return interaction.reply({ content: '❌ Não foi possível encontrar os dados deste verso. Pode ter sido movido ou excluído.', ephemeral: true });

            const [universo, uso] = rowData;
            const confirmRow = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId(`confirm_delete_verso_${rowIndex}`).setLabel('Sim, liberar verso').setStyle(ButtonStyle.Danger),
                new ButtonBuilder().setCustomId('cancel_delete_verso').setLabel('Cancelar').setStyle(ButtonStyle.Secondary)
            );
            await interaction.reply({ content: `Tem certeza que deseja liberar o verso **${universo}** (${uso || 'Geral'})? Esta ação não pode ser desfeita e concederá 1 Token de Aparência, além de desvincular o domínio do verso. Suas aparências registradas individualmente continuarão salvas.`, components: [confirmRow] });
        }

        if (interaction.customId.startsWith('confirm_delete_verso_') || interaction.customId === 'cancel_delete_verso') {
            if (interaction.customId === 'cancel_delete_verso') {
                return interaction.update({ content: 'Operação cancelada.', components: [] });
            }

            await interaction.deferUpdate();
            const rowIndex = parseInt(interaction.customId.split('_')[3], 10);

            const res = await sheets.spreadsheets.values.get({ spreadsheetId, range: `UNIVERSO!A${rowIndex}:C${rowIndex}` });
            const rowData = res.data.values?.[0];

            await sheets.spreadsheets.values.clear({ spreadsheetId, range: `UNIVERSO!A${rowIndex}:C${rowIndex}` });
            let userDb = await client.database.userData.findOne({ uid: interaction.user.id, uServer: interaction.guild?.id });
            if (!userDb) userDb = await client.database.userData.findOne({ uid: interaction.user.id });

            if (userDb) {
                userDb.tokenAp = (userDb.tokenAp || 0) + 1;
                await userDb.save();
            }
            
            const saldoAtual = userDb ? userDb.tokenAp : '—';
            await interaction.editReply({ content: `✅ Verso liberado com sucesso! Você recebeu 1 Token de Aparência (Saldo: ${saldoAtual}). O domínio do verso foi retirado e suas aparências individuais permanecem protegidas.`, components: [] });

            // Log de Deleção de Verso
            if (rowData) {
                const [universo, uso] = rowData;

                const channelDescarte = await client.channels.fetch('1435999188230996091').catch(() => null);
                if (channelDescarte) {
                    const embedDescarte = new EmbedBuilder()
                        .setTitle(`🗑️ VERSO DESCARTADO`)
                        .setDescription(`O verso **${universo}** (${uso || 'Uso não especificado'}) foi descartado e está livre para uso!`)
                        .setColor("#ff0000")
                        .setFooter({ text: `Descartado por: ${interaction.user.username}`, iconURL: interaction.user.displayAvatarURL() })
                        .setTimestamp();
                    await channelDescarte.send({ embeds: [embedDescarte] });
                }

                await logOperacao(client, interaction.user, 'Liberar', 'Verso', {
                    nome: universo,
                    uso: uso
                });
            }
        }

        if (interaction.customId.startsWith('confirm_delete_ap_') || interaction.customId === 'cancel_delete_ap') {
            if (interaction.customId === 'cancel_delete_ap') {
                return interaction.update({ content: 'Operação cancelada.', components: [] });
            }

            await interaction.deferUpdate();
            const rowIndex = parseInt(interaction.customId.split('_')[3], 10);

            const res = await sheets.spreadsheets.values.get({ spreadsheetId, range: `INDIVIDUAIS!A${rowIndex}:D${rowIndex}` });
            const rowData = res.data.values?.[0];

            await sheets.spreadsheets.values.clear({ spreadsheetId, range: `INDIVIDUAIS!A${rowIndex}:D${rowIndex}` });
            let userDb = await client.database.userData.findOne({ uid: interaction.user.id, uServer: interaction.guild?.id });
            if (!userDb) userDb = await client.database.userData.findOne({ uid: interaction.user.id });

            if (userDb) {
                userDb.tokenAp = (userDb.tokenAp || 0) + 1;
                await userDb.save();
            }
            
            const saldoAtual = userDb ? userDb.tokenAp : '—';
            await interaction.editReply({ content: `✅ Aparência liberada com sucesso! Você tem agora ${saldoAtual} token(s) de aparência para registrar novas.`, components: [] });

            // Log de Deleção
            if (rowData) {
                const [aparencia, universo, personagem] = rowData;

                const channelDescarte = await client.channels.fetch('1435999188230996091').catch(() => null);
                if (channelDescarte) {
                    const embedDescarte = new EmbedBuilder()
                        .setTitle(`🗑️ APARÊNCIA DESCARTADA`)
                        .setDescription(`A aparência **${aparencia}** de **${universo}** foi descartada e está livre para uso!`)
                        .setColor("#ff0000")
                        .setFooter({ text: `Descartada por: ${interaction.user.username}`, iconURL: interaction.user.displayAvatarURL() })
                        .setTimestamp();
                    await channelDescarte.send({ embeds: [embedDescarte] });
                }

                await logOperacao(client, interaction.user, 'Liberar', 'Aparência', {
                    nome: aparencia,
                    universo: universo,
                    personagem: personagem
                });
            }
        }
    }

    if (interaction.isModalSubmit()) {
        if (interaction.customId.startsWith('modal_edit_appearance_')) {
            const rowIndex = parseInt(interaction.customId.split('_')[3], 10);
            const novoNome = interaction.fields.getTextInputValue('edit_ap_nome');
            const novoUniverso = interaction.fields.getTextInputValue('edit_ap_universo');
            const novoPersonagem = interaction.fields.getTextInputValue('edit_ap_personagem');

            await interaction.deferReply();

            const res = await sheets.spreadsheets.values.get({ spreadsheetId, range: `INDIVIDUAIS!D${rowIndex}:D${rowIndex}` });
            const jogador = res.data.values?.[0]?.[0] || ''; // Mantém o dono original

            // Busca dados antigos para o log antes de atualizar
            const resAntigo = await sheets.spreadsheets.values.get({ spreadsheetId, range: `INDIVIDUAIS!A${rowIndex}:C${rowIndex}` });
            const [antigoNome, antigoUniverso, antigoPersonagem] = resAntigo.data.values?.[0] || ['', '', ''];

            await sheets.spreadsheets.values.update({
                spreadsheetId,
                range: `INDIVIDUAIS!A${rowIndex}:D${rowIndex}`,
                valueInputOption: "USER_ENTERED",
                resource: {
                    values: [[novoNome, novoUniverso, novoPersonagem, jogador]],
                },
            });

            await logOperacao(client, interaction.user, 'Editar', 'Aparência', {
                nome: novoNome,
                universo: novoUniverso,
                personagem: novoPersonagem,
                antigo: {
                    nome: antigoNome,
                    universo: antigoUniverso,
                    personagem: antigoPersonagem
                }
            });

            await interaction.editReply({ content: '✅ Os dados da aparência foram atualizados com sucesso!' });
        }

        if (interaction.customId.startsWith('modal_edit_verso_')) {
            const rowIndex = parseInt(interaction.customId.split('_')[3], 10);
            const novoNome = (interaction.fields.getTextInputValue('edit_verso_nome') || '').trim();
            const especificacao = (interaction.fields.getTextInputValue('edit_verso_especificacao') || '').trim();

            let categoria = null;
            try {
                const vals = interaction.fields.getStringSelectValues('edit_verso_categoria');
                categoria = vals?.[0] || null;
            } catch (_) {
                const field = interaction.fields?.fields?.get('edit_verso_categoria');
                categoria = field?.values?.[0] || field?.value || null;
            }

            await interaction.deferReply({ flags: 64 });

            if (!novoNome || !especificacao || !categoria || !CATEGORIAS_VALIDAS.has(categoria)) {
                return interaction.editReply({ content: '❌ Preencha o nome do verso, escolha uma categoria válida e informe a especificação do uso.' });
            }

            const resAntigo = await sheets.spreadsheets.values.get({ spreadsheetId, range: `UNIVERSO!A${rowIndex}:C${rowIndex}` });
            const [antigoNome, antigoUso, jogador] = resAntigo.data.values?.[0] || ['', '', ''];
            if (!antigoNome) {
                return interaction.editReply({ content: '❌ Este verso não foi encontrado na planilha (pode ter sido movido ou excluído).' });
            }

            const novoUso = `${categoria} - ${especificacao}`;

            await sheets.spreadsheets.values.update({
                spreadsheetId,
                range: `UNIVERSO!A${rowIndex}:C${rowIndex}`,
                valueInputOption: "USER_ENTERED",
                resource: {
                    values: [[novoNome, novoUso, jogador]],
                },
            });

            await logOperacao(client, interaction.user, 'Editar', 'Verso', {
                nome: novoNome,
                uso: novoUso,
                antigo: {
                    nome: antigoNome,
                    uso: antigoUso || '—'
                }
            });

            await interaction.editReply({
                content: `✅ Verso atualizado com sucesso!\n• **Universo:** ${novoNome}\n• **Novo Escopo/Uso:** \`${novoUso}\``
            });
        }
    }
}

module.exports = { handleAppearanceInteraction };