// Pure GPU arbitration rules shared by the HTTP route and the queue worker.
export function gpuLlmStartVerdict({ activeJob, workerBusy }) {
  if (activeJob || workerBusy) {
    return 'Un rendu est en cours ou démarre : attends la fin de la file GPU avant de lancer le LLM.';
  }
  return true;
}

export function generationArbitration({ gpuLlmActive, priority }) {
  if (!gpuLlmActive) return 'run';
  return priority === 'llm' ? 'wait' : 'stop-llm';
}

export function shouldResumeLlm({ canResume, priority, queued }) {
  return !!canResume && priority === 'generations' && !queued;
}
