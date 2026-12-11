// Regras de cálculo. Espelham scripts/metricas.py: mudou lá, muda aqui.

export function haversine(lon1, lat1, lon2, lat2) {
  const r = 6371008.8;
  const toRad = (g) => (g * Math.PI) / 180;
  const p1 = toRad(lat1);
  const p2 = toRad(lat2);
  const dp = p2 - p1;
  const dl = toRad(lon2 - lon1);
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}

export const raio = (zona, p) => (zona === 'urbana' ? p.raio_urbano_m : p.raio_rural_m);

export function statusDe(cob, pop, p) {
  if (!pop || cob == null) return 'sem';
  if (cob >= p.limiar_bom) return 'bom';
  if (cob >= p.limiar_atencao) return 'atencao';
  return 'prioridade';
}

// setores: [{lon, lat, pop, area, zona}]; ubs: [{lon, lat}]
export function cobertura(setores, ubs, p) {
  const porArea = new Map();
  let pop = 0, popCob = 0, popUrb = 0, popUrbCob = 0;
  for (const s of setores) {
    let d = Infinity;
    for (const u of ubs) {
      const x = haversine(s.lon, s.lat, u.lon, u.lat);
      if (x < d) d = x;
    }
    const coberto = d <= raio(s.zona, p);
    const a = porArea.get(s.area) || { pop: 0, pop_cob: 0 };
    a.pop += s.pop;
    if (coberto) a.pop_cob += s.pop;
    porArea.set(s.area, a);
    pop += s.pop;
    if (coberto) popCob += s.pop;
    if (s.zona === 'urbana') {
      popUrb += s.pop;
      if (coberto) popUrbCob += s.pop;
    }
  }
  const semUbs = ubs.length === 0;
  for (const a of porArea.values()) {
    a.cob = a.pop && !semUbs ? a.pop_cob / a.pop : null;
    a.status = statusDe(a.cob, a.pop, p);
  }
  return {
    porArea,
    cidade: { pop, popCob, cob: pop && !semUbs ? popCob / pop : null, popUrb, popUrbCob, cobUrb: popUrb && !semUbs ? popUrbCob / popUrb : null },
  };
}

export function maisProximos(lon, lat, pontos, n = 3) {
  return pontos
    .map((p) => ({ p, dist: haversine(lon, lat, p.lon, p.lat) }))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, n);
}

// Melhor local para uma nova UBS: entre os centroides dos setores, o que passaria
// a cobrir mais moradores hoje descobertos (busca exaustiva, poucas centenas de setores).
export function melhorLocal(setores, ubs, p) {
  const desc = [];
  for (const s of setores) {
    let d = Infinity;
    for (const u of ubs) d = Math.min(d, haversine(s.lon, s.lat, u.lon, u.lat));
    if (d > raio(s.zona, p)) desc.push(s);
  }
  let melhor = null;
  for (const c of setores) {
    let ganho = 0;
    for (const s of desc) {
      if (haversine(c.lon, c.lat, s.lon, s.lat) <= raio(s.zona, p)) ganho += s.pop;
    }
    if (!melhor || ganho > melhor.ganho) melhor = { lon: c.lon, lat: c.lat, area: c.area, ganho };
  }
  return melhor;
}

// Polígono aproximando um círculo de raio r metros (para desenhar o raio das UBS)
export function circulo(lon, lat, r, passos = 48) {
  const coords = [];
  const dLat = r / 111320;
  const dLon = r / (111320 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= passos; i++) {
    const t = (i / passos) * 2 * Math.PI;
    coords.push([lon + dLon * Math.cos(t), lat + dLat * Math.sin(t)]);
  }
  return coords;
}
