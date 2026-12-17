import { useEffect, useMemo, useRef, useState } from 'react'

// What kind of step an approval is about, in plain words, above the exact change.
const ASKS = {
  edit: 'Code Puppy wants to create or change a file. This is the change:',
  execute: 'Code Puppy wants to run this command:',
  other: 'Code Puppy wants to use this tool:',
  plan: 'Code Puppy has a plan and wants your go-ahead before working on it:',
  question: '',
}
const TITLES = { approval: 'Code Puppy is asking permission', plan: 'Code Puppy\u2019s plan', question: 'Code Puppy has a question' }
const isReject = (option) => option.label === 'Deny' || option.kind?.startsWith('reject')

/**
 * One of Code Puppy's own questions, exactly as it asks it: every native
 * option (Approve / Approve for this session / Deny for an approval), the
 * model's own multiple-choice questions, and a typed answer. For an approval,
 * typed words deny the call and are sent to the model as the reason (Code
 * Puppy's own rule). Nothing is ever answered by itself: no timer, no default
 * yes. The safe choice has the focus; Escape denies (or declines).
 * Text in the dialog can be selected and copied without answering anything.
 * `onStop` stops the whole reply from here too: the dialog covers the Stop
 * button, and the puppy may ask again straight after an answer.
 */
export default function QuestionDialog({ request, onAnswer, onStop }) {
  const questions = request.questions?.length ? request.questions : [{ header: '', question: request.title, options: request.options ?? [], multiSelect: false }]
  const approval = request.questionKind === 'approval'
  const [picked, setPicked] = useState({}) // header -> [labels]
  const [typed, setTyped] = useState({}) // header -> text
  const [copied, setCopied] = useState(false)
  const safeButton = useRef(null)

  const decline = useMemo(
    () => () => {
      const reject = questions[0]?.options?.find(isReject)
      onAnswer(request.id, approval && reject ? { choices: { [questions[0].header]: [reject.label] } } : { decline: true })
    },
    [request.id, approval, questions, onAnswer],
  )

  useEffect(() => {
    setPicked({})
    setTyped({})
    safeButton.current?.focus()
    const onKeyDown = (event) => event.key === 'Escape' && decline()
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [request.id])

  const single = questions.length === 1 && !questions[0].multiSelect
  const answerWith = (header, label) => onAnswer(request.id, { choices: { [header]: [label] } })
  const toggle = (header, label, multi) =>
    setPicked((current) => {
      const now = current[header] ?? []
      return { ...current, [header]: multi ? (now.includes(label) ? now.filter((l) => l !== label) : [...now, label]) : [label] }
    })
  const typedAny = Object.values(typed).some((text) => text.trim())
  const complete = questions.every((q) => (picked[q.header]?.length ?? 0) > 0 || (typed[q.header] ?? '').trim())
  const submit = () => {
    const custom = Object.fromEntries(Object.entries(typed).filter(([, text]) => text.trim()))
    const choices = Object.fromEntries(Object.entries(picked).filter(([header]) => !custom[header]))
    onAnswer(request.id, { choices, custom })
  }
  const copyDetail = async () => {
    await window.workshop.copyText([request.title, request.detail].filter(Boolean).join('\n\n'))
    setCopied(true)
  }

  return (
    <div className="modal-backdrop">
      <div className="modal modal--permission question-dialog" role="alertdialog" aria-modal="true" aria-labelledby="question-title" data-testid="permission-popup" data-kind={request.questionKind}>
        <h2 id="question-title" className="modal__title">
          {TITLES[request.questionKind] ?? TITLES.question}
        </h2>
        {approval && <p className="modal__what">{request.title}</p>}
        {ASKS[request.kind] && <p className="modal__ask">{ASKS[request.kind]}</p>}
        {request.detail && (
          <pre className="modal__detail" data-testid="permission-detail">
            {request.detail}
          </pre>
        )}
        {request.notes?.length > 0 && (
          <ul className="modal__notes" data-testid="permission-notes">
            {request.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        )}
        {(request.detail || approval) && (
          <button type="button" className="button button--ghost question-dialog__copy" onClick={copyDetail} data-testid="question-copy">
            {copied ? 'Copied' : 'Copy text'}
          </button>
        )}

        {questions.map((question) => (
          <fieldset key={question.header || question.question} className="question-dialog__question" data-testid="native-question">
            {(!approval || questions.length > 1) && <legend className="question-dialog__legend">{question.question}</legend>}
            {single ? (
              <div className="modal__actions question-dialog__options">
                {question.options.map((option) => (
                  <button
                    key={option.label}
                    type="button"
                    ref={isReject(option) ? safeButton : undefined}
                    className={`button ${isReject(option) ? 'button--reject' : 'button--allow'}`}
                    title={option.description || undefined}
                    disabled={typedAny && approval}
                    onClick={() => answerWith(question.header, option.label)}
                    data-testid="question-option"
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="question-dialog__choices">
                {question.options.map((option) => (
                  <label key={option.label} className="question-dialog__choice">
                    <input
                      type={question.multiSelect ? 'checkbox' : 'radio'}
                      name={question.header}
                      checked={(picked[question.header] ?? []).includes(option.label)}
                      onChange={() => toggle(question.header, option.label, question.multiSelect)}
                    />
                    <span>
                      <strong>{option.label}</strong>
                      {option.description && <span className="question-dialog__description"> {option.description}</span>}
                    </span>
                  </label>
                ))}
              </div>
            )}
            <label className="question-dialog__typed">
              <span>{approval ? 'Or say no, with a reason for Code Puppy:' : 'Or type your own answer:'}</span>
              <textarea
                rows={2}
                value={typed[question.header] ?? ''}
                onChange={(event) => setTyped((current) => ({ ...current, [question.header]: event.target.value }))}
                data-testid="question-typed"
              />
            </label>
          </fieldset>
        ))}

        <div className="modal__actions">
          {(!single || typedAny) && (
            <button type="button" className={`button ${approval ? 'button--reject' : 'button--send'}`} disabled={!single && !complete} onClick={submit} data-testid="question-submit">
              {approval ? 'Say no, with this reason' : 'Send answer'}
            </button>
          )}
          {!approval && (
            <button ref={safeButton} type="button" className="button button--ghost" onClick={decline} data-testid="question-decline">
              Don&apos;t answer
            </button>
          )}
          {onStop && (
            <button type="button" className="button button--stop" onClick={onStop} data-testid="question-stop">
              Stop the reply
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
