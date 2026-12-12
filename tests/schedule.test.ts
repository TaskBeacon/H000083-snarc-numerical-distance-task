import { expect, it } from "vitest";
import { generateParityPlans, generateMagnitudePlans, summarizeTrials } from "../src/utils";

it("matches desktop digit sequence and reversed mapping", () => {
  const plans = generateParityPlans({mapping:"odd_left",practice_trials:12,
    experimental_trials:90,seed:83083,block_idx:0});
  expect(plans.slice(0,6).map(p=>p.target_number)).toEqual([8,1,5,3,2,0]);
  expect(plans.filter(p=>!p.is_practice)).toHaveLength(90);
  expect(plans.every(p=>(p.correct_key==="f")===Boolean(p.target_number%2))).toBe(true);
});

it("preserves the distance design and empty means", () => {
  const plans = generateMagnitudePlans({mapping:"larger_left",practice_trials:20,
    experimental_trials:120,seed:83083,block_idx:2});
  expect(plans.slice(0,6).map(p=>p.target_number)).toEqual([60,32,67,58,31,54]);
  expect(plans.filter(p=>!p.is_practice)).toHaveLength(120);
  expect(plans.every(p=>p.distance===Math.abs(65-p.target_number)&&p.distance>0)).toBe(true);
  expect(summarizeTrials([]).mean_rt).toBeNull();
});
