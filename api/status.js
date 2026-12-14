// GET /api/status?id=ORD...  -> diz se a cobrança foi paga (consulta direto o Mercado Pago)
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  const id = String(req.query.id || "");
  if (!/^ORD[A-Za-z0-9]+$/.test(id)) return res.status(400).json({ erro: "id inválido" });

  const token = process.env.MP_ACCESS_TOKEN;
  if (!token) return res.status(500).json({ erro: "Falta configurar o MP_ACCESS_TOKEN na Vercel" });

  try {
    const r = await fetch(`https://api.mercadopago.com/v1/orders/${id}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const o = await r.json();
    if (!r.ok) return res.status(502).json({ erro: "Falha ao consultar o pagamento" });

    const pagamento = o.transactions?.payments?.[0];
    const criadaEm = new Date(o.created_date).getTime();

    // Só vale se for uma cobrança desta lâmpada, de R$ 0,99 e recente.
    const valida =
      Number(o.total_amount) === 0.99 &&
      String(o.external_reference || "").startsWith("lampada-") &&
      Date.now() - criadaEm < 40 * 60 * 1000;

    const aprovado = o.status === "processed" || pagamento?.status === "processed";

    return res.status(200).json({
      pago: Boolean(valida && aprovado),
      status: o.status,
      detalhe: o.status_detail
    });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ erro: "Erro interno" });
  }
};
