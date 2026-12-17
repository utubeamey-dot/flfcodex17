import { CONTACT } from './FireTiming.js';

export const LOOP_START = 0.48;
export const LAUGH_START = 152;
const STRIKE = 1.96;
const LAND = 0.54;

// Seconds, optical-flow frame. The eyelids close at 44. The two stones
// cross at 33, then meet under load at 64 before the wrists recoil.
const beats = [
    [0, 24], [0.34, 29], [0.46, 33], [0.60, 37],
    [0.90, 43], [0.99, 44], [1.09, 46], [1.37, 52],
    [1.73, 59], [1.84, 60], [1.96, 64], [2.07, 69],
    [2.30, 74], [STRIKE + LAND, 76],
];
const reaction = [
    [LAND, 76], [0.76, 96], [0.99, 116], [1.22, 142], [1.39, LAUGH_START],
];
const smooth = (x) => {
    const u = Math.min(1, Math.max(0, x));
    return u * u * (3 - 2 * u);
};
// Monotone cubic timing: carry velocity through each pose, stop only
// at the extreme reaches. No interpolation across the baked spark frames.
function pose(keys, t) {
    const i = keys.findIndex(([at]) => at >= t);
    if (i <= 0) return keys[0][1];
    const [a, from] = keys[i - 1], [b, to] = keys[i];
    const slope = j => (keys[j][1] - keys[j-1][1]) / (keys[j][0] - keys[j-1][0]);
    const tangent = j => j === 0 || j === keys.length - 1 ? 0 :
        2 / (1 / slope(j) + 1 / slope(j + 1));
    const u = (t - a) / (b - a);
    return from + (to - from) * smooth(u) +
        (b - a) * u * (1 - u) * ((1 - u) * tangent(i - 1) - u * tangent(i));
}

export function preparationAge(time) {
    const stroke = 1.84 - Math.abs(time % 3.68 - 1.84);
    return stroke - STRIKE;
}

export function kindlingLoop(age, progress) {
    const t = STRIKE + age;
    const tap = t - 0.46;
    const laughing = age >= 1.39;
    // The smile, shoulders and head move together through the original
    // take. Ease through the two ends without repeating the ignition.
    const laughPhase = (age - 1.39) * Math.PI / 0.94;
    const frame = laughing ? LAUGH_START + 18 * (1 - Math.cos(laughPhase))
        : age >= LAND ? pose(reaction, age) : pose(beats, t);
    const strength = smooth((progress - LOOP_START) / (CONTACT - LOOP_START));
    const fall = Math.max(0, Math.min(1, age / LAND));
    const heat = smooth((age - LAND) / 0.64);
    const flight = smooth(age / 0.045) * (1 - smooth((age - LAND) / 0.10));
    return {
        frame, laughing, strength, fall, flight,
        title: smooth((age - 1.39) / 0.52),
        tap: smooth(tap / 0.035) * (1 - smooth((tap - 0.035) / 0.13)) * strength,
        burstTime: age, heat,
    };
}
