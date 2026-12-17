import { codePuppyReport } from '../code-puppy-check.js'

/**
 * The welcome's look at Code Puppy: installed? running? compatible? With the exact commands to type when it is
 * missing, and "Check again". (Whether an AI is connected is the next step's business.)
 */
export default function CodePuppyCheck({ connection, onCheckAgain }) {
  const report = codePuppyReport(connection)
  return (
    <div className={`code-puppy-check code-puppy-check--${report.tone}`} role="status" data-testid="welcome-code-puppy" data-tone={report.tone}>
      <p className="code-puppy-check__headline">{report.headline}</p>
      {report.lines.map((line) => (
        <p key={line} className="code-puppy-check__line">
          {line}
        </p>
      ))}
      {report.commands.length > 0 && (
        <pre className="code-puppy-check__commands">
          <code>{report.commands.join('\n')}</code>
        </pre>
      )}
      {report.tone === 'bad' && (
        <button type="button" className="button button--ghost" onClick={onCheckAgain} data-testid="welcome-check-again">
          Check again
        </button>
      )}
    </div>
  )
}
