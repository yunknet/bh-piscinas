/* Dados da empresa exibidos no site e no orçamento. Ajuste pelo .env. */
module.exports = {
  nome: process.env.EMPRESA_NOME || 'BH Piscinas e Spa',
  slogan: process.env.EMPRESA_SLOGAN || 'Piscinas · Spas · Hidromassagem',
  cidade: process.env.EMPRESA_CIDADE || 'Belo Horizonte/MG',
  contato: process.env.EMPRESA_CONTATO || 'WhatsApp · Instagram @bhpiscina',
  whatsapp: process.env.WHATSAPP_NUMERO || '', // ex.: 5531999999999 (botão "falar com vendedor")
  instagram: 'https://www.instagram.com/bhpiscina',
  validade_dias: Number(process.env.VALIDADE_DIAS || 7),
};
