export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const r = (x: number) => (x * Math.PI) / 180;
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lon2 - lon1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Estimativa quando não há rota de carro: linha reta x 1,4, média de 30 km/h. */
export function approxLeg(lat1: number, lon1: number, lat2: number, lon2: number) {
  const km = haversineKm(lat1, lon1, lat2, lon2) * 1.4;
  return { km, min: (km / 30) * 60, approx: true };
}
