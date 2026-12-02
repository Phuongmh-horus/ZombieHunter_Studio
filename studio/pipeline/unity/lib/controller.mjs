// AnimatorController (.controller YAML) -> states, motions, transitions, parameters (values as serialised).
import { parseDoc } from './unity-yaml.mjs';
import { num, idOf } from './prefab.mjs';

const PARAM_TYPE = { 1: 'Float', 3: 'Int', 4: 'Bool', 9: 'Trigger' };
const COND_MODE = { 1: 'If', 2: 'IfNot', 3: 'Greater', 4: 'Less', 6: 'Equals', 7: 'NotEqual' };

/** motionOf(ref) -> clip key (registers the clip); returns null for unknown. */
export function readController(project, file, motionOf) {
  const docs = project.docs(file);
  const byId = new Map(docs.map((d) => [d.fileId, d]));
  const body = (ref) => { const d = byId.get(idOf(ref)); return d ? parseDoc(d, file).body : null; };
  const ctl = parseDoc(docs.find((d) => d.classId === 91), file).body;
  const stateName = new Map();
  const motion = (ref) => {
    if (!ref || idOf(ref) === '0') return null;
    if (!ref.guid) {
      const bt = body(ref);
      if (bt && bt.m_Childs) return { blendTree: bt.m_Name, blendParameter: bt.m_BlendParameter, blendParameterY: bt.m_BlendParameterY, blendType: num(bt.m_BlendType), children: bt.m_Childs.map((ch) => ({ motion: motion(ch.m_Motion), threshold: num(ch.m_Threshold), timeScale: num(ch.m_TimeScale, 1), position: [num(ch.m_Position?.x), num(ch.m_Position?.y)] })) };
      return null;
    }
    return motionOf(ref);
  };
  const transition = (ref) => {
    const t = body(ref);
    if (!t) return null;
    return {
      to: t.m_DstState && idOf(t.m_DstState) !== '0' ? stateName.get(idOf(t.m_DstState)) ?? idOf(t.m_DstState) : null,
      isExit: num(t.m_IsExit) === 1,
      conditions: (t.m_Conditions || []).map((c) => ({ mode: COND_MODE[num(c.m_ConditionMode)] || num(c.m_ConditionMode), parameter: c.m_ConditionEvent, threshold: num(c.m_EventTreshold) })),
      hasExitTime: num(t.m_HasExitTime) === 1, exitTime: num(t.m_ExitTime), duration: num(t.m_TransitionDuration), offset: num(t.m_TransitionOffset), fixedDuration: num(t.m_HasFixedDuration, 1) === 1,
      interruptionSource: num(t.m_InterruptionSource), canTransitionToSelf: num(t.m_CanTransitionToSelf, 1) === 1, mute: num(t.m_Mute) === 1, solo: num(t.m_Solo) === 1,
    };
  };
  const layers = [];
  for (const layer of ctl.m_AnimatorLayers || []) {
    const states = [];
    const anyState = [];
    let defaultState = null;
    const visitSM = (smRef, prefix) => {
      const sm = body(smRef);
      if (!sm) return;
      for (const cs of sm.m_ChildStates || []) {
        const s = body(cs.m_State);
        stateName.set(idOf(cs.m_State), prefix + s.m_Name);
      }
      for (const cs of sm.m_ChildStates || []) {
        const s = body(cs.m_State);
        states.push({
          name: prefix + s.m_Name, speed: num(s.m_Speed, 1), speedParameter: num(s.m_SpeedParameterActive) ? s.m_SpeedParameter : null,
          cycleOffset: num(s.m_CycleOffset), mirror: num(s.m_Mirror) === 1, writeDefaults: num(s.m_WriteDefaultValues, 1) === 1, tag: s.m_Tag || '',
          motion: motion(s.m_Motion), transitions: (s.m_Transitions || []).map(transition).filter(Boolean),
        });
      }
      anyState.push(...(sm.m_AnyStateTransitions || []).map(transition).filter(Boolean));
      if (!defaultState && sm.m_DefaultState && idOf(sm.m_DefaultState) !== '0') defaultState = stateName.get(idOf(sm.m_DefaultState));
      for (const child of sm.m_ChildStateMachines || []) visitSM(child.m_StateMachine, `${prefix}${body(child.m_StateMachine)?.m_Name}/`);
    };
    visitSM(layer.m_StateMachine, '');
    layers.push({ name: layer.m_Name, weight: num(layer.m_DefaultWeight, 1), blending: num(layer.m_BlendingMode), defaultState, states, anyState });
  }
  return {
    name: ctl.m_Name,
    parameters: (ctl.m_AnimatorParameters || []).map((p) => ({ name: p.m_Name, type: PARAM_TYPE[num(p.m_Type)] || num(p.m_Type), default: num(p.m_Type) === 1 ? num(p.m_DefaultFloat) : num(p.m_Type) === 3 ? num(p.m_DefaultInt) : num(p.m_DefaultBool) === 1 })),
    layers,
  };
}
