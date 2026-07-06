interface ProfileCheckErrorOutput {
  stdout?: string
  stderr?: string
  fallback?: string
}

export function createProfileCheckErrorMessage(output: ProfileCheckErrorOutput): string {
  const combinedOutput = [output.stdout, output.stderr]
    .filter((value): value is string => Boolean(value))
    .join('\n')
  const details =
    extractProfileCheckErrorLines(combinedOutput).join('\n') ||
    combinedOutput.trim() ||
    output.fallback?.trim() ||
    ''

  return details ? `Profile Check Failed:\n${details}` : 'Profile Check Failed'
}

function extractProfileCheckErrorLines(output: string): string[] {
  return output
    .split(/\r?\n/)
    .filter((line) => line.includes('level=error'))
    .map((line) => line.split('level=error').slice(1).join('level=error').trim())
    .filter(Boolean)
}
