const { InteractionType } = require('discord.js');

// Importa os novos handlers de interação
const { handleLoreInteraction } = require('./loreInteraction.js');
const { handleAppearanceInteraction } = require('./appearanceInteraction.js');
const { handleFichaInteraction } = require('./fichaInteraction.js');
const { handleQuestInteraction } = require('./questInteraction.js');
const { handleLojaInteraction } = require('./lojaInteraction.js');
const { handleEmbedEditInteraction } = require('./embedInteraction.js');
const { listenerInteractionUpg } = require('./upgradeInteractions.js');

module.exports = class {
    constructor(client) {
        this.client = client;
    }

    async run(interaction) {
        try {
            if (this.client.maintenance && !this.client.owners.includes(interaction.user.id)) {
                if (interaction.isRepliable()) {
                    return interaction.reply({ content: '🛠️ O bot está em modo de manutenção/desenvolvimento. Por favor, aguarde.', flags: 64 }).catch(() => {});
                }
                return;
            }

            if (interaction.isChatInputCommand()) {
                const command = this.client.slashCommands.get(interaction.commandName);
                if (!command) {
                    await interaction.reply({ content: 'Comando não encontrado.', flags: 64 });
                    return;
                }

                await command.execute(interaction);
            } else if (interaction.isAutocomplete()) {
                const command = this.client.slashCommands.get(interaction.commandName);
                if (!command || !command.autocomplete) return;
                try {
                    await command.autocomplete(interaction);
                } catch (error) {
                    console.error(`Erro no autocomplete para o comando ${interaction.commandName}:`, error);
                }
            } else if (interaction.type === InteractionType.MessageComponent || interaction.type === InteractionType.ModalSubmit) {
                const customId = interaction.customId;

                if (customId.startsWith('lore_') || customId.startsWith('delete_chapter_') || customId.startsWith('add_chapter_modal_') || customId.startsWith('edit_page_modal_') || customId.startsWith('add_image_modal_')) {
                    await handleLoreInteraction(interaction, this.client);
                } else if (customId.startsWith('approve_quest_') || customId.startsWith('reject_quest_')) {
                    await handleQuestInteraction(interaction, this.client);
                } else if (
                    customId.startsWith('edit_appearance_') || 
                    customId.startsWith('delete_appearance_') || 
                    customId.startsWith('confirm_delete_ap_') || 
                    customId.startsWith('modal_edit_appearance_') ||
                    customId.startsWith('edit_verso_') ||
                    customId.startsWith('modal_edit_verso_') ||
                    customId.startsWith('delete_verso_') ||
                    customId.startsWith('confirm_delete_verso_')
                ) {
                    await handleAppearanceInteraction(interaction, this.client);
                } else if (
                    customId.startsWith('loja') || customId.startsWith('approve_loja_') || customId.startsWith('reject_loja_') || customId.startsWith('categoria_') || customId.startsWith('prev_item_') || customId.startsWith('next_item_') || customId.startsWith('buy_item_')
                ) {
                    await handleLojaInteraction(interaction, this.client);
                } else if (
                    customId.startsWith('modal_edit_ficha_') || 
                    customId.startsWith('modal_edit_habilidade_') ||
                    customId.startsWith('modal_edit_subhab_') ||
                    customId.startsWith('modal_add_image_hab_') ||
                    customId.startsWith('modal_add_image_subhab_')
                ) {
                    await handleFichaInteraction(interaction, this.client);
                } else if (customId === 'upgrade_start' || customId.startsWith('upgrade_') || customId.startsWith('upgrade_modal_') || customId.startsWith('upgrade_adm_navegar_reject_')) {
                    await listenerInteractionUpg(interaction, this.client);
                }else if(customId === 'btn_edit') {
                    await handleEmbedEditInteraction(interaction, this.client);
                } else if (customId.startsWith('aceitar_troca_') || customId.startsWith('recusar_troca_')) {
                    const { handleTradeResponse } = require('../api/APARENCIA/troca.js');
                    const isAccept = customId.startsWith('aceitar_troca_');
                    await handleTradeResponse(interaction, this.client, isAccept);
                } else if (customId.startsWith('cron_')) {
                    const cronManager = require('../api/cron/cronManager.js');
                    await cronManager.handleCronInteraction(interaction);
                } else if (customId.startsWith('db_')) {
                    const dbMonitor = require('../api/dbMonitor.js');
                    await dbMonitor.handleDbInteraction(interaction);
                } else if (customId.startsWith('ai_log_')) {
                    const { handleAiLogInteraction } = require('../api/aiUsageManager.js');
                    await handleAiLogInteraction(interaction);
                } else if (customId.startsWith('cortador_')) {
                    const { handleCortadorInteraction } = require('../commands/util/cortador.js');
                    await handleCortadorInteraction(interaction);
                } else if (customId.startsWith('painel_')) {
                    const { handlePainelInteraction } = require('../commands/config/painel.js');
                    await handlePainelInteraction(interaction, this.client);
                } else if (customId.startsWith('botmsg_del_')) {
                    const { handleBotMessageDeleteInteraction } = require('../api/botMessageDeletion.js');
                    await handleBotMessageDeleteInteraction(interaction, this.client);
                } else if (customId.startsWith('migracao_')) {
                    const { handleMigracaoInteraction } = require('../api/cron/lembreteMigracao.js');
                    await handleMigracaoInteraction(interaction, this.client);
                }
            }
            
            // Dispara o logger em background
            if (!interaction.isAutocomplete()) {
                require('../api/commandLogger.js').logInteraction(interaction, this.client).catch(()=>{});
            }
            
        } catch (err) {
            if (err.code === 10062 || err.code === 40060) {
                console.warn(`[INTERACTION] Erro ${err.code} ao processar interação (ignorado): ${err.message}`);
                return;
            }
            console.error('Erro global ao processar interação:', err);
            if (interaction.replied || interaction.deferred) return;
            await interaction.reply({ content: 'Ocorreu um erro ao executar este comando!', flags: 64 }).catch(() => {});
        }
    }
};