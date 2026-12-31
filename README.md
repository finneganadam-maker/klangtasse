# Music_Downloader_Ableton

Papa Fini is a small desktop app for Mac and Windows. Paste a link, pick WAV, MP3, M4A or MP4, and drag the finished song into Ableton Live.

For private use. Only download music you are allowed to use.

## Develop

Needs Node.js and a Mac.

```sh
npm install
npm run tools      # downloads yt-dlp, ffmpeg and deno into vendor/
npm start
```

## Test

```sh
npm test
npm run build:mac && npm run test:e2e   # clicks through the real app, needs internet
```

## Build

```sh
npm run build:mac   # dist/mac-arm64/Papa Fini.app
npm run build:win   # dist/Papa-Fini-Setup.exe
```

The UI font Figtree is licensed under the SIL Open Font License, see `ui/fonts/figtree-LICENSE.txt`.
