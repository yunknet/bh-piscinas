/* ============ CONFIG DO SITE ============
   WEBHOOK_URL: webhook do fluxo n8n "BH Piscinas - Receber Orçamento"
     produção: https://SEU-N8N/webhook/orcamento-bh-piscinas
     teste local (node pdf-service.js com DEV_WEBHOOK=1): /dev/webhook-orcamento
   WHATSAPP_FALLBACK: número da loja (55 + DDD + número). Usado quando o site
     é aberto sem o link da IA (sem ?t=TOKEN): o orçamento vai pelo wa.me.
   ======================================== */
window.BH_CONFIG = {
  WEBHOOK_URL: "/dev/webhook-orcamento",
  WHATSAPP_FALLBACK: "5531900000000",
};
