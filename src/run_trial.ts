import {
  set_trial_context,
  type StimBank,
  type TaskSettings,
  type TrialBuilder,
  type TrialSnapshot
} from "psyflow-web";

import type { TrialPlan } from "./utils";

type Settings = TaskSettings & Record<string, unknown>;

function triggerMap(settings: Settings) {
  const triggers = settings.triggers as Record<string, unknown>;
  return ((triggers?.map && typeof triggers.map === "object")
    ? triggers.map
    : triggers) as Record<string, number>;
}

function responseOf(snapshot: TrialSnapshot, unitLabel: string) {
  const value = snapshot.units[unitLabel]?.response;
  return typeof value === "string" && value ? value : null;
}

export function runTrial(
  trial: TrialBuilder,
  plan: TrialPlan,
  options: {
    settings: Settings;
    stimBank: StimBank;
    block_id: string;
    block_idx: number;
  }
) {
  const { settings, stimBank, block_id, block_idx } = options;
  const triggers = triggerMap(settings);
  const factors = { ...plan, block_idx, phase: plan.judgment, subject_id: settings.subject_id,
    run_mode: settings.preview_mode === "demo" ? "demo" : "human" };
  for (const [key, value] of Object.entries(factors)) trial.setTrialState(key, value);

  const context = (
    unit: any,
    phase: string,
    deadline: number,
    keys: string[],
    stimId: string
  ) => set_trial_context(unit, {
    trial_id: trial.trial_id,
    phase,
    deadline_s: deadline,
    valid_keys: keys,
    block_id,
    condition_id: plan.condition_id,
    task_factors: { ...factors, stage: phase },
    stim_id: stimId
  });
  const responseTriggers = { f: triggers.left_response, j: triggers.right_response };
  const state = {
    targetLabel: plan.judgment === "parity" ? "parity_target" : "magnitude_target",
    postLabel: "magnitude_post_target_response",
    targetDuration: Number(
      plan.judgment === "parity"
        ? settings.parity_response_window
        : settings.magnitude_target_duration
    )
  };

  if (plan.judgment === "parity") {
    const frameDuration = Number(settings.parity_frame_duration);
    const frame = trial.unit("parity_frame").addStim(stimBank.get("parity_frame"));
    context(frame, "parity_frame", frameDuration, [], "empty_parity_frame");
    frame.show({ duration: frameDuration, onset_trigger: triggers.parity_frame }).to_dict();

    const targetDuration = Number(settings.parity_response_window);
    const target = trial.unit("parity_target").addStim(
      stimBank.get("parity_frame"),
      stimBank.rebuild("parity_digit", { text: String(plan.target_number) })
    );
    context(
      target,
      "parity_target",
      targetDuration,
      ["f", "j"],
      `parity_digit_${plan.target_number}`
    );
    target.captureResponse({
      keys: ["f", "j"],
      correct_keys: [plan.correct_key],
      duration: targetDuration,
      onset_trigger: triggers[`parity_${plan.parity}_${plan.magnitude_side}`],
      response_trigger: responseTriggers,
      timeout_trigger: triggers.parity_timeout,
      terminate_on_response: false
    }).to_dict();
  } else {
    const attentionDuration = Number(settings.magnitude_attention_duration);
    const attention = trial.unit("magnitude_attention").addStim(stimBank.get("attention_rect"));
    context(
      attention,
      "magnitude_attention",
      attentionDuration,
      [],
      "white_attention_rectangle"
    );
    attention.show({ duration: attentionDuration, onset_trigger: triggers.magnitude_attention }).to_dict();

    const delayDuration = Number(settings.magnitude_delay_duration);
    const delay = trial.unit("magnitude_delay").addStim(stimBank.get("blank"));
    context(delay, "magnitude_delay", delayDuration, [], "blank");
    delay.show({ duration: delayDuration }).to_dict();

    const targetDuration = Number(settings.magnitude_target_duration);
    const target = trial.unit("magnitude_target").addStim(
      stimBank.rebuild("magnitude_number", { text: String(plan.target_number) })
    );
    context(
      target,
      "magnitude_target",
      targetDuration,
      ["f", "j"],
      `magnitude_number_${plan.target_number}`
    );
    target.captureResponse({
      keys: ["f", "j"],
      correct_keys: [plan.correct_key],
      duration: targetDuration,
      onset_trigger: triggers[`magnitude_${plan.distance_bin}_${plan.magnitude_side}`],
      response_trigger: responseTriggers,
      terminate_on_response: false
    }).to_dict();

    const remaining = Number(settings.magnitude_response_window) - targetDuration;
    const post = trial
      .unit("magnitude_post_target_response")
      .addStim(stimBank.get("blank"))
      .when((snapshot) => responseOf(snapshot, "magnitude_target") === null);
    context(
      post,
      "magnitude_post_target_response",
      remaining,
      ["f", "j"],
      "blank_response_window"
    );
    post.captureResponse({
      keys: ["f", "j"],
      correct_keys: [plan.correct_key],
      duration: remaining,
      response_trigger: responseTriggers,
      timeout_trigger: triggers.magnitude_timeout,
      terminate_on_response: false
    }).to_dict();

    const hold = trial
      .unit("magnitude_post_target_hold")
      .addStim(stimBank.get("blank"))
      .when((snapshot) => responseOf(snapshot, "magnitude_target") !== null);
    context(hold, "magnitude_post_target_hold", remaining, [], "blank_hold");
    hold.show({ duration: remaining }).to_dict();
  }

  const itiDuration = Number(
    plan.judgment === "parity"
      ? settings.parity_iti_duration
      : settings.magnitude_iti_duration
  );
  const iti = trial.unit("iti").addStim(stimBank.get("blank"));
  context(iti, "iti", itiDuration, [], "blank");
  iti.show({ duration: itiDuration, onset_trigger: triggers.iti }).to_dict();

  trial.finalize((snapshot, _runtime, helpers) => {
    const targetResponse = responseOf(snapshot, state.targetLabel);
    const postResponse = plan.judgment === "magnitude"
      ? responseOf(snapshot, state.postLabel)
      : null;
    const response = targetResponse ?? postResponse;
    const targetRt = snapshot.units[state.targetLabel]?.rt;
    const postRt = snapshot.units[state.postLabel]?.rt;
    const responseRt = targetResponse
      ? (typeof targetRt === "number" ? targetRt : null)
      : postResponse && typeof postRt === "number"
        ? state.targetDuration + postRt
        : null;
    const correct = response !== null && response === plan.correct_key;
    helpers.setTrialState("response_key", response ?? "");
    helpers.setTrialState(
      "response_side",
      response === "f" ? "left" : response === "j" ? "right" : ""
    );
    helpers.setTrialState("response_rt", responseRt);
    helpers.setTrialState("correct", correct);
    helpers.setTrialState(
      "outcome",
      response === null ? "timeout" : correct ? "correct" : "incorrect"
    );
  });
  return trial;
}

export { runTrial as run_trial };
export default runTrial;
