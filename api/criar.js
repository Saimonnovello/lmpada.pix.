// GET  /api/criar -> teste: mostra se o servidor está no ar e se o token foi configurado
// POST /api/criar -> cria uma cobrança Pix de R$ 0,99 no Mercado Pago (Orders API)
const crypto = require("crypto");

const VALOR = "0.99";
const API = "https://api.mercadopago.com/v1/orders";

const esperar = ms => new Promise(r => setTimeout(r, ms));

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const token = process.env.MP_ACCESS_TOKEN;

  if (req.method === "GET") {
    return res.status(200).json({ ok: true, credencial: Boolean(token) });
  }
  if (req.method !== "POST") return res.status(405).json({ erro: "Método não permitido" });
  if (!token) return res.status(500).json({ erro: "Falta configurar o MP_ACCESS_TOKEN na Vercel" });

  try {
    const r = await fetch(API, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`,
        "X-Idempotency-Key": crypto.randomUUID()
      },
      body: JSON.stringify({
        type: "online",
        total_amount: VALOR,
        external_reference: "lampada-" + crypto.randomUUID(),
        processing_mode: "automatic",
        transactions: {
          payments: [{
            amount: VALOR,
            payment_method: { id: "pix", type: "bank_transfer" },
            expiration_time: "PT30M"
          }]
        },
        payer: { email: process.env.PAYER_EMAIL || "pagador@exemplo.com" }
      })
    });

    let ordem = await r.json();
    if (!r.ok) {
      console.error("Mercado Pago recusou a criação:", JSON.stringify(ordem));
      const detalhe = ordem?.errors?.[0]?.message || ordem?.errors?.[0]?.code || ordem?.message || "";
      return res.status(502).json({ erro: "O Mercado Pago recusou a cobrança", detalhe: String(detalhe).slice(0, 200) });
    }

    // A criação pode ser assíncrona: se o QR ainda não veio, consulta a order de novo.
    for (let i = 0; i < 4 && !ordem?.transactions?.payments?.[0]?.payment_method?.qr_code; i++) {
      await esperar(1000);
      const g = await fetch(`${API}/${ordem.id}`, { headers: { Authorization: `Bearer ${token}` } });
      if (g.ok) ordem = await g.json();
    }

    const pm = ordem?.transactions?.payments?.[0]?.payment_method;
    if (!pm?.qr_code) {
      console.error("Order sem QR code:", JSON.stringify(ordem));
      return res.status(502).json({ erro: "Pix ainda não disponível, tente novamente" });
    }

    return res.status(200).json({
      id: ordem.id,
      qr_code: pm.qr_code,
      qr_code_base64: pm.qr_code_base64 || ""
    });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ erro: "Erro interno" });
  }
};
