import {
  StimBank,
  SubInfo,
  TaskSettings,
  TrialBuilder,
  mountTaskApp,
  next_trial_id,
  parsePsyflowConfig,
  reset_trial_counter,
  set_trial_context,
  type CompiledTrial,
  type ReducedTrialRow
} from "psyflow-web";

import { runTrial } from "./src/run_trial";
import {
  blockSpecs,
  generateMagnitudePlans,
  generateParityPlans,
  summarizeTrials,
  type BlockSpec
} from "./src/utils";

type Settings = TaskSettings & Record<string, unknown>;
type ScreenValues =
  | Record<string, unknown>
  | ((rows: ReducedTrialRow[]) => Record<string, unknown>);

const TASK_ID = "H000083-snarc-numerical-distance-task";

async function loadText(url: URL, label: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Failed to load ${label}`);
  return response.text();
}

function triggerMap(settings: Settings) {
  const triggers = settings.triggers as Record<string, unknown>;
  return ((triggers?.map && typeof triggers.map === "object")
    ? triggers.map
    : triggers) as Record<string, number>;
}

function waitScreen(
  stimBank: StimBank,
  id: string,
  stimId: string,
  index: number,
  values?: ScreenValues
): CompiledTrial {
  const trial = new TrialBuilder({
    trial_id: id,
    block_id: id,
    trial_index: index,
    condition: id
  });
  const unit = trial.unit(id).addStim(
    values
      ? (_snapshot, runtime) => stimBank.get_and_format(
          stimId,
          typeof values === "function" ? values(runtime.getReducedRows()) : values
        )
      : stimBank.get(stimId)
  );
  set_trial_context(unit, {
    trial_id: id,
    phase: id,
    valid_keys: ["space"],
    block_id: id,
    condition_id: id,
    task_factors: { stage: id },
    stim_id: stimId
  });
  unit.waitAndContinue({ keys: ["space"] });
  return trial.excludeFromReduced().build();
}

function signalStage(
  stimBank: StimBank,
  id: string,
  trigger: number,
  index: number
): CompiledTrial {
  const trial = new TrialBuilder({
    trial_id: id,
    block_id: id,
    trial_index: index,
    condition: id
  }).omitIfEmpty();
  const unit = trial.unit(id).addStim(stimBank.get("blank"));
  set_trial_context(unit, {
    trial_id: id,
    phase: id,
    deadline_s: 0.001,
    valid_keys: [],
    block_id: id,
    condition_id: id,
    task_factors: { stage: id },
    stim_id: "blank"
  });
  unit.show({ duration: 0.001, onset_trigger: trigger });
  return trial.excludeFromReduced().build();
}

function mappingLabels(spec: BlockSpec) {
  if (spec.judgment === "parity") {
    return spec.mapping === "even_left"
      ? { judgment_name: "奇偶判断", left_rule: "偶数", right_rule: "奇数" }
      : { judgment_name: "奇偶判断", left_rule: "奇数", right_rule: "偶数" };
  }
  return spec.mapping === "smaller_left"
    ? { judgment_name: "大小比较", left_rule: "小于 65", right_rule: "大于 65" }
    : { judgment_name: "大小比较", left_rule: "大于 65", right_rule: "小于 65" };
}

function percent(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}

function formatRt(value: number | null) {
  return value == null ? "--" : `${Math.round(value * 1000)} ms`;
}

export function buildTrials(settings: Settings, stimBank: StimBank) {
  reset_trial_counter();
  const triggers = triggerMap(settings);
  const seed = Number(settings.plan_seed);
  const specs = blockSpecs(seed);
  const trials: CompiledTrial[] = [
    signalStage(stimBank, "experiment_start", triggers.experiment_start, -3),
    waitScreen(stimBank, "instruction", "instruction", -2)
  ];
  let globalIndex = 0;

  specs.forEach((spec, blockIdx) => {
    const labels = mappingLabels(spec);
    const practiceTrials = Number(
      spec.judgment === "parity"
        ? settings.parity_practice_trials
        : settings.magnitude_practice_trials
    );
    const experimentalTrials = Number(
      spec.judgment === "parity"
        ? settings.parity_experimental_trials
        : settings.magnitude_experimental_trials
    );
    const blockId = `${spec.judgment}_${spec.mapping}`;
    trials.push(
      waitScreen(stimBank, `block_instruction_${blockIdx + 1}`, "block_instruction", globalIndex++, {
        block_number: blockIdx + 1,
        total_blocks: specs.length,
        ...labels,
        practice_trials: practiceTrials,
        experimental_trials: experimentalTrials
      }),
      signalStage(stimBank, `block_start_${blockIdx + 1}`, triggers.block_start, globalIndex++)
    );
    const plans = spec.judgment === "parity"
      ? generateParityPlans({
          mapping: spec.mapping as "even_left" | "odd_left",
          practice_trials: practiceTrials,
          experimental_trials: experimentalTrials,
          seed,
          block_idx: blockIdx
        })
      : generateMagnitudePlans({
          mapping: spec.mapping as "smaller_left" | "larger_left",
          practice_trials: practiceTrials,
          experimental_trials: experimentalTrials,
          seed,
          block_idx: blockIdx
        });
    for (const plan of plans) {
      const trial = new TrialBuilder({
        trial_id: next_trial_id(),
        block_id: blockId,
        trial_index: globalIndex++,
        condition: plan.condition_id
      });
      runTrial(trial, plan, {
        settings,
        stimBank,
        block_id: blockId,
        block_idx: blockIdx
      });
      trials.push(trial.build());
    }
    trials.push(
      signalStage(stimBank, `block_end_${blockIdx + 1}`, triggers.block_end, globalIndex++),
      waitScreen(
        stimBank,
        `block_break_${blockIdx + 1}`,
        "block_break",
        globalIndex++,
        (rows) => {
          const summary = summarizeTrials(
            rows.filter((row) => String(row.block_id) === blockId)
          );
          return {
            block_number: blockIdx + 1,
            total_blocks: specs.length,
            accuracy: percent(summary.accuracy),
            mean_rt: formatRt(summary.mean_rt),
            omissions: summary.omissions
          };
        }
      )
    );
  });

  trials.push(
    waitScreen(stimBank, "good_bye", "good_bye", globalIndex++, (rows) => {
      const parity = summarizeTrials(rows.filter((row) => row.judgment === "parity"));
      const magnitude = summarizeTrials(rows.filter((row) => row.judgment === "magnitude"));
      return {
        parity_accuracy: percent(parity.accuracy),
        parity_rt: formatRt(parity.mean_rt),
        magnitude_accuracy: percent(magnitude.accuracy),
        magnitude_rt: formatRt(magnitude.mean_rt)
      };
    }),
    signalStage(stimBank, "experiment_end", triggers.experiment_end, globalIndex++)
  );
  return trials;
}

export async function main(root: HTMLElement) {
  const yamlText = await loadText(
    new URL("./config/config.yaml", import.meta.url),
    "./config/config.yaml"
  );
  const parsed = parsePsyflowConfig(yamlText, import.meta.url);
  const settings = TaskSettings.from_dict(parsed.task_config) as Settings;
  settings.triggers = parsed.trigger_config;
  const stimBank = new StimBank(parsed.stim_config);
  return mountTaskApp({
    root,
    task_id: TASK_ID,
    task_name: "SNARC and Numerical Distance Task",
    task_description:
      "Browser companion for canonical T000083 parity-SNARC and numerical-distance task.",
    settings,
    subInfo: new SubInfo(parsed.subform_config),
    stimBank,
    buildTrials: () => buildTrials(settings, stimBank)
  });
}

export default main;
