export function EmptyState() {
  return (
    <div className="mx-auto max-w-reader px-4 py-10 sm:px-8">
      <h1 className="text-xl font-semibold">Nothing open yet</h1>
      <p className="mt-2 max-w-prose text-base text-muted-foreground">
        Paste a YouTube link above, or add an mp3 or mp4 file. The transcript opens here, with timecodes in the margin,
        and stays in your library on this computer.
      </p>

      <dl className="mt-8 grid max-w-prose gap-5 text-sm">
        <div>
          <dt className="font-medium">YouTube links</dt>
          <dd className="mt-1 text-muted-foreground">
            Scriptly uses the captions the video already has, so it takes seconds. A video without captions has nothing
            to fetch. YouTube sometimes blocks these requests from VPNs and cloud servers.
          </dd>
        </div>
        <div>
          <dt className="font-medium">Audio and video files</dt>
          <dd className="mt-1 text-muted-foreground">
            Transcribed on this computer with Whisper, nothing is uploaded. The first file downloads the model (about
            500 MB), and a long recording takes minutes, not seconds.
          </dd>
        </div>
        <div>
          <dt className="font-medium">What leaves your computer</dt>
          <dd className="mt-1 text-muted-foreground">
            Only translations (Google Translate) and summaries (Google Gemini, with your own key), and only when you ask
            for them.
          </dd>
        </div>
      </dl>
    </div>
  );
}
