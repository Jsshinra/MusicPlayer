import { useCallback, useEffect, useState } from 'react'

export interface DepsState {
  checked: boolean
  checking: boolean
  ytdlp: boolean
  ffmpeg: boolean
}

export function useDepsCheck(): DepsState & { recheck: () => void } {
  const [deps, setDeps] = useState<DepsState>({ checked: false, checking: true, ytdlp: false, ffmpeg: false })

  const check = useCallback(() => {
    setDeps((s) => ({ ...s, checking: true }))
    window.downloadAPI.checkDeps().then(({ ytdlp, ffmpeg }) => {
      setDeps({ checked: true, checking: false, ytdlp, ffmpeg })
    }).catch(() => {
      setDeps({ checked: true, checking: false, ytdlp: false, ffmpeg: false })
    })
  }, [])

  useEffect(() => { check() }, [check])

  return { ...deps, recheck: check }
}
