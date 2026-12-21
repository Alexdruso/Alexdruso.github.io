// The home page's figure: a Black–Scholes call struck at 100, six months to
// expiry, zero rates. Used at build time for the first drawing and in the
// browser when the slider moves.
const STRIKE = 100;
const YEARS = 0.5;
const SPOT_MIN = 50; // the x axis covers 50..150
const VALUE_MAX = 55; // the y axis covers 0..55

const pdf = (x: number) => Math.exp(-(x * x) / 2) / Math.sqrt(2 * Math.PI);

/** Normal CDF, Abramowitz & Stegun 26.2.17 (error below 1e-7). */
function cdf(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const tail = pdf(x) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x > 0 ? 1 - tail : tail;
}

function call(spot: number, vol: number) {
  const sd = vol * Math.sqrt(YEARS);
  const d1 = Math.log(spot / STRIKE) / sd + sd / 2;
  return {
    value: spot * cdf(d1) - STRIKE * cdf(d1 - sd),
    delta: cdf(d1),
    vega: (spot * pdf(d1) * Math.sqrt(YEARS)) / 100, // per volatility point
  };
}

/** SVG paths (in a 100 x 100 viewBox) and readouts for a volatility such as 0.32. */
export function callFigure(vol: number) {
  const y = (value: number) => (100 - (value / VALUE_MAX) * 100).toFixed(2);
  const points = Array.from({ length: 101 }, (_, x) => `${x} ${y(call(SPOT_MIN + x, vol).value)}`).join('L');
  const atStrike = call(STRIKE, vol);
  return {
    curve: `M${points}`,
    fill: `M${points}L100 ${y(50)}L50 100L0 100Z`,
    payoff: `M0 100H50L100 ${y(50)}`,
    drop: `M50 ${y(atStrike.value)}V100`,
    dot: `${y(atStrike.value)}%`,
    value: atStrike.value.toFixed(2),
    delta: atStrike.delta.toFixed(3),
    vega: atStrike.vega.toFixed(3),
  };
}
