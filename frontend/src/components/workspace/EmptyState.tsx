/** Shown with an empty library: the strip is there, blank, where a recording's tape will run. */
export function EmptyState() {
  return (
    <div className="grid min-h-full grid-cols-[2.75rem_minmax(0,1fr)] md:grid-cols-[5.5rem_minmax(0,1fr)]">
      <div aria-hidden className="flex justify-center py-5 md:pl-10">
        <div className="w-1.5 rounded-full bg-foreground/10 md:w-2" />
      </div>
      <div className="max-w-reader pb-16 pl-1 pr-4 pt-6 md:pl-2 md:pr-10 md:pt-9">
        <h1 className="condensed text-[1.9rem] font-bold leading-[1.06] md:text-doc">Nothing transcribed yet</h1>
        <p className="mt-3 max-w-[60ch] text-read text-muted-foreground">
          Paste a YouTube link at the top, or add an mp3 or mp4 file. The transcript opens here, with timecodes in the
          margin and the whole recording drawn down this edge, and stays in your library on this computer.
        </p>

        <dl className="mt-10 max-w-[60ch] space-y-6">
          <div>
            <dt className="text-ui font-bold">YouTube links</dt>
            <dd className="mt-1 text-ui text-muted-foreground">
              Scriptly uses the captions the video already has, so it takes seconds. A video without captions has
              nothing to fetch. YouTube sometimes blocks these requests from VPNs and cloud servers.
            </dd>
          </div>
          <div>
            <dt className="text-ui font-bold">Audio and video files</dt>
            <dd className="mt-1 text-ui text-muted-foreground">
              Transcribed on this computer with Whisper, nothing is uploaded. The first file downloads the model (about
              500 MB), and a long recording takes minutes, not seconds.
            </dd>
          </div>
          <div>
            <dt className="text-ui font-bold">What leaves your computer</dt>
            <dd className="mt-1 text-ui text-muted-foreground">
              Only translations (Google Translate) and summaries (Google Gemini, with your own key), and only when you
              ask for them.
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
