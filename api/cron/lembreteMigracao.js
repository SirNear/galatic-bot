const cronManager = require('./cronManager.js');
const { google } = require("googleapis");
const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  ModalBuilder,
  LabelBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require("discord.js");
const { logOperacao } = require("../APARENCIA/logAparencia.js");

const SPREADSHEET_ID = process.env.SPREADSHEET_ID || "17L8NZsgH5_tjPhj4eIZogbeteYN54WG8Ex1dpXV3aCo";
const ITEMS_PER_PAGE = 15;

const CATEGORIAS_VERSO = [
  { label: 'Poder', description: 'Para quem quer extrair a mecânica mágica/física.', value: '[Poder]' },
  { label: 'Lore', description: 'Mitologia, deuses, geopolítica.', value: '[Lore]' },
  { label: 'Biologia', description: 'Bestiário, ecossistemas, raças.', value: '[Biologia]' },
  { label: 'Itens', description: 'Armas, tecnologia, mechas.', value: '[Itens]' },
  { label: 'Aparências', description: 'Somente aparências do verso.', value: '[Aparências]' },
  { label: 'Domínio Total', description: 'Registro completo do Universo (ativa trava de tokens).', value: '[Domínio Total]' },
];

const CATEGORIAS_VALIDAS = new Set(CATEGORIAS_VERSO.map(c => c.value));

function normalize(str) {
  return String(str || "")
    .toLowerCase()
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function isVersoAntigo(uso) {
  return Boolean(uso && String(uso).toLowerCase().includes("[domínio total] - antigo"));
}

function getSheetsClient() {
  if (!process.env.GOOGLE_CREDENTIALS) return null;
  const auth = new google.auth.GoogleAuth({
    credentials: JSON.parse(process.env.GOOGLE_CREDENTIALS),
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  return google.sheets({ version: "v4", auth });
}

async function fetchPendingVersosByPlayer(sheets, jogadorName) {
  const resShe = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: "UNIVERSO!A:C",
  });

  const rows = resShe.data.values || [];
  const targetNorm = normalize(jogadorName);
  const pendentes = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length < 3) continue;

    const verso = String(row[0] || "").trim();
    const uso = String(row[1] || "").trim();
    const jogador = String(row[2] || "").trim();

    if (verso && isVersoAntigo(uso) && normalize(jogador) === targetNorm) {
      pendentes.push({ rowIndex: i + 1, verso, uso, jogador });
    }
  }

  pendentes.sort((a, b) => a.verso.localeCompare(b.verso, 'pt-BR', { sensitivity: 'base' }));
  return pendentes;
}

function buildMigracaoMessagePayload(jogador, userDbId, pendentes, page = 0) {
  if (!pendentes || pendentes.length === 0) {
    const embedConcluido = new EmbedBuilder()
      .setColor("#2ecc71")
      .setTitle("✅ Todos os seus Versos foram atualizados!")
      .setDescription(
        `Parabéns, **${jogador}**!\n\n` +
        `Você não possui mais nenhum verso pendente no formato antigo (\`[Domínio Total] - Antigo\`).\n` +
        `Sua conta está regularizada no novo sistema de **Categorias Modulares**!`
      )
      .setFooter({ text: "Galatic Bot - Sistema de Migração de Versos" })
      .setTimestamp();

    return { embeds: [embedConcluido], components: [] };
  }

  const totalPages = Math.max(1, Math.ceil(pendentes.length / ITEMS_PER_PAGE));
  const safePage = Math.max(0, Math.min(page, totalPages - 1));
  const startIdx = safePage * ITEMS_PER_PAGE;
  const pageItems = pendentes.slice(startIdx, startIdx + ITEMS_PER_PAGE);

  const listaFormatada = pageItems
    .map((item, idx) => `**${startIdx + idx + 1}.** ${item.verso}`)
    .join('\n')
    .substring(0, 1024);

  const embAvi = new EmbedBuilder()
    .setColor("#ff0000")
    .setTitle("⚠️ Ação Necessária: Atualização do Sistema de Versos")
    .setDescription(
      `Olá, **${jogador}**!\n\n` +
      `O sistema de registros de Versos e Universos do RPG foi **atualizado**. Nós abandonamos o uso de porcentagens para focar em **Categorias Modulares**.\n\n` +
      `Notamos que você ainda possui **${pendentes.length} registro(s)** no formato antigo (marcados como \`[Domínio Total] - Antigo\`). **Enquanto eles não forem atualizados, sua conta continuará travada para registrar novos universos.**\n\n` +
      `Selecione qualquer verso no **menu abaixo** para atualizar na hora para as novas tags modulares (\`[Poder]\`, \`[Lore]\`, \`[Biologia]\`, \`[Itens]\`, \`[Aparências]\` ou \`[Domínio Total]\`), ou consulte o tutorial:\n` +
      `🔗 **Tutorial de Atualização:** <#1517590947993489568>`
    )
    .addFields({
      name: `📋 Versos que faltam corrigir (${startIdx + 1}–${startIdx + pageItems.length} de ${pendentes.length})`,
      value: listaFormatada || 'Nenhum verso nesta página.',
      inline: false
    })
    .setFooter({
      text: `Página ${safePage + 1}/${totalPages} • Total pendente: ${pendentes.length} • Galatic Bot`
    })
    .setTimestamp();

  const selectOptions = pageItems.map((item, idx) =>
    new StringSelectMenuOptionBuilder()
      .setLabel(`${startIdx + idx + 1}. ${item.verso}`.substring(0, 100))
      .setDescription(`Linha ${item.rowIndex} • Clique para alterar a categoria e o uso`.substring(0, 100))
      .setValue(String(item.rowIndex))
  );

  const rowSelect = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`migracao_select_${userDbId}_${safePage}`)
      .setPlaceholder('✏️ Selecione um verso desta página para alterar agora...')
      .addOptions(selectOptions)
  );

  const components = [rowSelect];

  if (totalPages > 1) {
    const rowNav = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`migracao_first_${userDbId}_0`)
        .setEmoji('⏮️')
        .setStyle(ButtonStyle.Primary)
        .setDisabled(safePage === 0),
      new ButtonBuilder()
        .setCustomId(`migracao_prev_${userDbId}_${Math.max(0, safePage - 1)}`)
        .setLabel('◀️ Anterior')
        .setStyle(ButtonStyle.Primary)
        .setDisabled(safePage === 0),
      new ButtonBuilder()
        .setCustomId(`migracao_next_${userDbId}_${Math.min(totalPages - 1, safePage + 1)}`)
        .setLabel('Próxima ▶️')
        .setStyle(ButtonStyle.Primary)
        .setDisabled(safePage >= totalPages - 1),
      new ButtonBuilder()
        .setCustomId(`migracao_last_${userDbId}_${totalPages - 1}`)
        .setEmoji('⏩')
        .setStyle(ButtonStyle.Primary)
        .setDisabled(safePage >= totalPages - 1),
      new ButtonBuilder()
        .setCustomId(`migracao_refresh_${userDbId}_${safePage}`)
        .setLabel('Atualizar')
        .setEmoji('🔄')
        .setStyle(ButtonStyle.Secondary)
    );
    components.push(rowNav);
  } else {
    const rowRefresh = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`migracao_refresh_${userDbId}_0`)
        .setLabel('Atualizar Lista')
        .setEmoji('🔄')
        .setStyle(ButtonStyle.Secondary)
    );
    components.push(rowRefresh);
  }

  return { embeds: [embAvi], components };
}

async function handleMigracaoInteraction(interaction, client) {
  const customId = interaction.customId;

  // 1. Seleção de verso no menu -> abre modal imediatamente (sem I/O antes de showModal)
  if (interaction.isStringSelectMenu() && customId.startsWith('migracao_select_')) {
    const parts = customId.split('_');
    const userDbId = parts[2];
    const pageStr = parts[3] || '0';
    const rowIndex = parseInt(interaction.values[0], 10);

    if (!userDbId || isNaN(rowIndex)) {
      return interaction.reply({ content: '❌ Não foi possível identificar este verso. Clique em **Atualizar** e tente novamente.', flags: 64 });
    }

    const selectedOpt = interaction.component?.options?.find(o => o.value === interaction.values[0]);
    const rawLabel = selectedOpt?.label || `Linha ${rowIndex}`;
    const versoLabel = rawLabel.replace(/^\d+\.\s*/, '').trim();

    const modal = new ModalBuilder()
      .setCustomId(`migracao_modal_${userDbId}_${rowIndex}_${pageStr}`)
      .setTitle(`Corrigir: ${versoLabel}`.substring(0, 45));

    const selectCategoria = new StringSelectMenuBuilder()
      .setCustomId('mig_categoria')
      .setPlaceholder('Selecione a nova categoria modular')
      .addOptions(
        CATEGORIAS_VERSO.map(cat =>
          new StringSelectMenuOptionBuilder()
            .setLabel(cat.label)
            .setDescription(cat.description)
            .setValue(cat.value)
        )
      );

    const inputEspecificacao = new TextInputBuilder()
      .setCustomId('mig_especificacao')
      .setStyle(TextInputStyle.Paragraph)
      .setPlaceholder('Descreva exatamente o que vai reter (Ex: Dobra de Fogo, Apenas aparências...)')
      .setRequired(true)
      .setMaxLength(300);

    modal.addLabelComponents(
      new LabelBuilder()
        .setLabel('Categoria Modular')
        .setStringSelectMenuComponent(selectCategoria),
      new LabelBuilder()
        .setLabel('Especificação do Uso')
        .setTextInputComponent(inputEspecificacao)
    );

    return interaction.showModal(modal);
  }

  // 2. Paginação e atualização manual da lista
  if (
    interaction.isButton() &&
    (customId.startsWith('migracao_first_') ||
      customId.startsWith('migracao_prev_') ||
      customId.startsWith('migracao_next_') ||
      customId.startsWith('migracao_last_') ||
      customId.startsWith('migracao_refresh_'))
  ) {
    await interaction.deferUpdate();

    const parts = customId.split('_');
    const userDbId = parts[2];
    const targetPage = parseInt(parts[3] || '0', 10) || 0;

    const userDb = await client.database.userData.findById(userDbId).catch(() => null);
    if (!userDb || !userDb.jogador) {
      return interaction.followUp({ content: '❌ Registro de jogador não encontrado no banco de dados.', flags: 64 });
    }

    const isDev = client.owners && client.owners.includes(interaction.user.id);
    if (userDb.uid !== interaction.user.id && !isDev) {
      return interaction.followUp({ content: '❌ Você não tem permissão para interagir com o aviso de outro jogador.', flags: 64 });
    }

    const sheets = getSheetsClient();
    if (!sheets) {
      return interaction.followUp({ content: '❌ Credenciais da planilha não configuradas no momento.', flags: 64 });
    }

    const pendentes = await fetchPendingVersosByPlayer(sheets, userDb.jogador);
    const payload = buildMigracaoMessagePayload(userDb.jogador, userDbId, pendentes, targetPage);
    return interaction.editReply(payload);
  }

  // 3. Envio do modal de atualização do verso
  if (interaction.isModalSubmit() && customId.startsWith('migracao_modal_')) {
    await interaction.deferUpdate();

    const parts = customId.split('_');
    const userDbId = parts[2];
    const rowIndex = parseInt(parts[3], 10);
    const currentPage = parseInt(parts[4] || '0', 10) || 0;

    const userDb = await client.database.userData.findById(userDbId).catch(() => null);
    if (!userDb || !userDb.jogador) {
      return interaction.followUp({ content: '❌ Registro de jogador não encontrado no banco de dados.', flags: 64 });
    }

    const isDev = client.owners && client.owners.includes(interaction.user.id);
    if (userDb.uid !== interaction.user.id && !isDev) {
      return interaction.followUp({ content: '❌ Você não tem permissão para alterar o verso de outro jogador.', flags: 64 });
    }

    const sheets = getSheetsClient();
    if (!sheets) {
      return interaction.followUp({ content: '❌ Credenciais da planilha não configuradas no momento.', flags: 64 });
    }

    let categoria = null;
    try {
      const vals = interaction.fields.getStringSelectValues('mig_categoria');
      categoria = vals?.[0] || null;
    } catch (_) {
      const field = interaction.fields?.fields?.get('mig_categoria');
      categoria = field?.values?.[0] || field?.value || null;
    }

    const especificacao = (interaction.fields.getTextInputValue('mig_especificacao') || '').trim();

    if (!categoria || !CATEGORIAS_VALIDAS.has(categoria)) {
      return interaction.followUp({ content: '❌ Categoria inválida. Tente novamente selecionando uma das categorias modulares.', flags: 64 });
    }

    if (!especificacao) {
      return interaction.followUp({ content: '❌ Por favor, preencha a especificação do uso do verso.', flags: 64 });
    }

    const rowRes = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: `UNIVERSO!A${rowIndex}:C${rowIndex}`,
    });

    const rowData = rowRes.data.values?.[0];
    if (!rowData || !rowData[0] || normalize(rowData[2]) !== normalize(userDb.jogador)) {
      const pendentesAtualizados = await fetchPendingVersosByPlayer(sheets, userDb.jogador);
      const payload = buildMigracaoMessagePayload(userDb.jogador, userDbId, pendentesAtualizados, currentPage);
      await interaction.editReply(payload);
      return interaction.followUp({
        content: '⚠️ A posição desse verso na planilha mudou ou ele já foi atualizado/removido. A sua lista foi atualizada automaticamente — selecione novamente se ainda estiver pendente.',
        flags: 64
      });
    }

    const [versoNome, usoAntigo] = rowData;
    const novoUso = `${categoria} - ${especificacao}`;

    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_ID,
      range: `UNIVERSO!B${rowIndex}`,
      valueInputOption: "USER_ENTERED",
      resource: {
        values: [[novoUso]],
      },
    });

    await logOperacao(client, interaction.user, 'Editar', 'Verso', {
      nome: versoNome,
      uso: novoUso,
      antigo: {
        nome: versoNome,
        uso: usoAntigo || '[Domínio Total] - Antigo'
      }
    });

    const pendentesRestantes = await fetchPendingVersosByPlayer(sheets, userDb.jogador);
    const payload = buildMigracaoMessagePayload(userDb.jogador, userDbId, pendentesRestantes, currentPage);
    await interaction.editReply(payload);

    return interaction.followUp({
      content:
        `✅ Verso **${versoNome}** atualizado com sucesso!\n` +
        `• **Novo registro:** \`${novoUso}\`\n` +
        (pendentesRestantes.length > 0
          ? `• **Restantes para corrigir:** \`${pendentesRestantes.length}\` verso(s).`
          : `• 🎉 **Parabéns!** Você concluiu a atualização de todos os seus versos!`),
      flags: 64
    });
  }
}

function initLembreteMigracao(client) {
  cronManager.registerJob({
    id: 'migracao_versos',
    name: '📜 Lembrete de Migração de Versos',
    schedule: '0 12 * * *',
    description: 'Verifica registros de versos no formato antigo na planilha do Google Drive e alerta os jogadores no privado com lista interativa.',
    taskFn: async () => {
      console.log("CRON: Iniciando aviso diário de migração de versos...");

      try {
        const sheets = getSheetsClient();
        if (!sheets) {
          console.warn("CRON Migração: GOOGLE_CREDENTIALS não encontrado.");
          return "Credenciais do Google não configuradas.";
        }

        const resShe = await sheets.spreadsheets.values.get({
          spreadsheetId: SPREADSHEET_ID,
          range: "UNIVERSO!A:C",
        });

        const rows = resShe.data.values || [];
        const pendentesPorJogador = new Map();

        for (let i = 1; i < rows.length; i++) {
          const row = rows[i];
          if (!row || row.length < 3) continue;

          const verso = String(row[0] || "").trim();
          const uso = String(row[1] || "").trim();
          const jogador = String(row[2] || "").trim();

          if (verso && jogador && isVersoAntigo(uso)) {
            if (!pendentesPorJogador.has(jogador)) {
              pendentesPorJogador.set(jogador, []);
            }
            pendentesPorJogador.get(jogador).push({
              rowIndex: i + 1,
              verso,
              uso,
              jogador,
            });
          }
        }

        let enviados = 0;
        for (const [jogador, pendentes] of pendentesPorJogador.entries()) {
          pendentes.sort((a, b) => a.verso.localeCompare(b.verso, 'pt-BR', { sensitivity: 'base' }));

          const userDb = await client.database.userData.findOne({ jogador: jogador });

          if (userDb && userDb.uid) {
            try {
              const userDis = await client.users.fetch(userDb.uid, { force: true });
              if (userDis) {
                const payload = buildMigracaoMessagePayload(jogador, String(userDb._id), pendentes, 0);
                await userDis.send(payload);
                enviados++;
                console.log(`CRON Migração: Aviso enviado para ${jogador} (${userDb.uid}) — ${pendentes.length} verso(s) pendente(s).`);
              }
            } catch (errEnv) {
              console.error(`CRON Migração: Erro ao enviar DM para ${jogador}:`, errEnv.message);
            }
          }
        }
        return `${pendentesPorJogador.size} jogador(es) pendente(s) identificado(s) (${enviados} avisado(s) por DM).`;
      } catch (err) {
        console.error("CRON Migração: Erro fatal na verificação diária:", err);
        throw err;
      }
    }
  });
}

initLembreteMigracao.handleMigracaoInteraction = handleMigracaoInteraction;
initLembreteMigracao.buildMigracaoMessagePayload = buildMigracaoMessagePayload;

module.exports = initLembreteMigracao;
