import messages from '../messages/ja.json';
import zh from '../messages/zh.json';
import en from '../messages/en.json';

// 网址连语言都不对时才会到这里，所以三种语言都写上
export default function NotFound() {
  return (
    <html lang="ja">
      <body>
        <main className="mx-auto grid max-w-xl gap-6 px-4 py-16">
          {[
            { lang: 'ja', href: '/ja', m: messages },
            { lang: 'zh-Hans', href: '/zh', m: zh },
            { lang: 'en', href: '/en', m: en },
          ].map(({ lang, href, m }) => (
            <p key={href} lang={lang}>
              {m.error.pageNotFound}
              <br />
              <a className="text-navy underline underline-offset-4" href={href}>
                {m.error.backHome}
              </a>
            </p>
          ))}
        </main>
      </body>
    </html>
  );
}
