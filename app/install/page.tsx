import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  path: "/install",
  title: "How to install",
  description:
    "How to set your animated ASCII wallpapers on Windows, Linux and macOS.",
});

const link = "underline hover:text-ink";

function Ext({ href, children }: { href: string; children: string }) {
  return (
    <a
      className={link}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
    </a>
  );
}

function Code({ children }: { children: string }) {
  return (
    <pre
      tabIndex={0}
      className="overflow-x-auto rounded-md bg-surface p-4 font-mono text-sm"
    >
      {children}
    </pre>
  );
}

export default function InstallPage() {
  return (
    <main className="wrap max-w-3xl space-y-10 py-16">
      <header className="space-y-3">
        <h1>How to install</h1>
        <p className="text-ink-mute">
          Every scene comes as MP4 video loops and PNG still images. Videos
          need a small wallpaper app, still images work everywhere without
          extra software.
        </p>
      </header>

      <section aria-labelledby="pick" className="space-y-3">
        <h2 id="pick">Which file to pick</h2>
        <p>
          Files are named{" "}
          <code className="font-mono text-sm">scene-WIDTHxHEIGHT.mp4</code> or{" "}
          <code className="font-mono text-sm">.png</code>. Pick the one that
          matches your monitor resolution.
        </p>
        <ul className="list-disc space-y-1 pl-6">
          <li>1920x1080 for Full HD</li>
          <li>2560x1440 for QHD</li>
          <li>3440x1440 for ultrawide 21:9 monitors</li>
          <li>3840x2160 for 4K</li>
          <li>
            Not sure? Take 3840x2160. It scales down to smaller screens.
          </li>
          <li>
            Files ending in <code className="font-mono text-sm">-art</code>{" "}
            are square (1080x1080).
          </li>
        </ul>
        <p>
          The videos are 12 second seamless loops at 60 fps (H.264). The PNG
          is a still of the same scene.
        </p>
      </section>

      <section aria-labelledby="windows" className="space-y-3">
        <h2 id="windows">Windows</h2>
        <h3>Video: Lively Wallpaper</h3>
        <p>
          <Ext href="https://github.com/rocksdanister/lively">
            Lively Wallpaper
          </Ext>{" "}
          is free and open source. You can get it from the Microsoft Store or
          as an installer from the project page.
        </p>
        <ol className="list-decimal space-y-1 pl-6">
          <li>Install and open Lively Wallpaper.</li>
          <li>Drag your MP4 file into the Lively window to add it.</li>
          <li>Select it in the library to set it as your wallpaper.</li>
        </ol>
        <p>
          Lively pauses the wallpaper while a fullscreen application or game
          runs. It can also pause on battery power, which helps on laptops.
          Check the performance options in the Lively settings.
        </p>
        <h3>Alternative: Wallpaper Engine</h3>
        <p>
          <Ext href="https://store.steampowered.com/app/431960/Wallpaper_Engine/">
            Wallpaper Engine
          </Ext>{" "}
          is a paid app on Steam. It supports MP4 videos.
        </p>
        <h3>Still image</h3>
        <p>
          Open Settings, then Personalization, then Background. Choose
          Picture and browse to your PNG.
        </p>
      </section>

      <section aria-labelledby="linux" className="space-y-3">
        <h2 id="linux">Linux</h2>
        <p>
          How you set a video wallpaper depends on your desktop. Pick the
          one you use.
        </p>
        <h3>KDE Plasma 6</h3>
        <ol className="list-decimal space-y-1 pl-6">
          <li>
            Right-click the desktop and choose Configure Desktop and
            Wallpaper.
          </li>
          <li>
            Choose Get New Plugins and search for Smart Video Wallpaper
            Reborn. Install it.
          </li>
          <li>
            Set it as your wallpaper type and select your MP4 file.
          </li>
        </ol>
        <p>
          Project page:{" "}
          <Ext href="https://github.com/luisbocanegra/plasma-smart-video-wallpaper-reborn">
            Smart Video Wallpaper Reborn
          </Ext>
          .
        </p>
        <h3>GNOME</h3>
        <p>
          The{" "}
          <Ext href="https://github.com/jeffshee/gnome-ext-hanabi">
            Hanabi extension
          </Ext>{" "}
          plays a video as your wallpaper. Follow the install steps on its
          project page for your GNOME version, enable the extension, then
          choose your MP4 file in its preferences. Some distributions also
          need the GTK 4 GStreamer media package.
        </p>
        <h3>Sway and other wlroots compositors</h3>
        <p>
          <Ext href="https://github.com/GhostNaN/mpvpaper">mpvpaper</Ext>{" "}
          plays a video on the wallpaper layer. Replace the output name, you
          can use <code className="font-mono text-sm">ALL</code> for every
          monitor:
        </p>
        <Code>{`mpvpaper -o "no-audio --loop" ALL /path/to/scene-2560x1440.mp4`}</Code>
        <h3>X11</h3>
        <p>
          Use{" "}
          <Ext href="https://github.com/mmhobi7/xwinwrap">xwinwrap</Ext>{" "}
          with mpv:
        </p>
        <Code>{`xwinwrap -b -s -fs -st -sp -nf -ov -fdt -- mpv -wid WID --really-quiet --no-audio --loop /path/to/scene-2560x1440.mp4`}</Code>
        <h3>Still image</h3>
        <p>
          Use the wallpaper setting of your desktop. On Sway you can use{" "}
          <code className="font-mono text-sm">
            swaybg -i image.png -m fill
          </code>
          . On X11 window managers you can use{" "}
          <code className="font-mono text-sm">feh --bg-fill image.png</code>.
        </p>
      </section>

      <section aria-labelledby="macos" className="space-y-3">
        <h2 id="macos">macOS</h2>
        <h3>Still image</h3>
        <p>
          macOS sets still images natively. Open System Settings, then
          Wallpaper, and add your PNG with Add Photo or Add Folder.
        </p>
        <h3>Video</h3>
        <p>
          macOS does not set video wallpapers on its own. You need a
          third-party app. One example that plays local MP4 files is{" "}
          <Ext href="https://github.com/0015/wallpaper-play">
            Wallpaper Play
          </Ext>
          . We do not test or support third-party apps.
        </p>
      </section>

      <section aria-labelledby="tips" className="space-y-3">
        <h2 id="tips">Multiple monitors and performance</h2>
        <ul className="list-disc space-y-1 pl-6">
          <li>
            Use the file that matches each monitor. Most apps let you set a
            different wallpaper per screen.
          </li>
          <li>
            A 4K video at 60 fps uses your GPU and battery. On weaker
            hardware or laptops, pick a lower resolution or use the pause
            options of your wallpaper app.
          </li>
        </ul>
      </section>

      <section aria-labelledby="faq" className="space-y-4">
        <h2 id="faq">FAQ</h2>
        <div className="space-y-1">
          <h3>I see black bars.</h3>
          <p>
            The file does not match your screen aspect ratio. Pick the size
            for your monitor, or set the fill or cover mode in your wallpaper
            app.
          </p>
        </div>
        <div className="space-y-1">
          <h3>The video stutters.</h3>
          <p>
            Turn on hardware video decoding in your wallpaper app or player
            if it has the option. Otherwise use a lower resolution.
          </p>
        </div>
        <div className="space-y-1">
          <h3>There is a gap when the loop restarts.</h3>
          <p>
            The video loops seamlessly. A short pause comes from the player.
            Check that looping of a single file is on and try another
            wallpaper app.
          </p>
        </div>
      </section>
    </main>
  );
}
