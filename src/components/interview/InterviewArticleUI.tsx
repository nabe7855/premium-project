import React from 'react';
import Link from 'next/link';
import DialogueBubble, { SpeakerType } from './DialogueBubble';
import FAQSection, { FaqItem } from './FAQSection';
import ProfileCard, { CastProfileData } from './ProfileCard';
import { prisma } from '@/lib/prisma';
import { getInterviewArticles } from '@/lib/actions/interview';

// ---------------------------------------------------------------------------
// インタビュー記事の本体UIコンポーネント（サーバーコンポーネント）
// amolab の NoteArticleUI に相当するもの
// ---------------------------------------------------------------------------

interface DialogueItem {
  type: 'dialogue' | 'narration' | 'editor_note' | 'photo';
  speaker?: 'interviewer' | 'cast'; // type=dialogue のとき
  speaker_name?: string;
  icon_url?: string;
  text?: string; // type=dialogue|narration|editor_note
  photo_key?: string; // type=photo
}

interface DialogueSection {
  heading?: string;
  items: DialogueItem[];
}

interface PhotoData {
  [key: string]: {
    url: string;
    alt?: string;
    caption?: string;
  };
}

interface InterviewArticleUIProps {
  article: {
    title: string;
    excerpt?: string | null;
    thumbnail_url?: string | null;
    author_name?: string | null;
    published_at?: Date | null;
    created_at: Date;
    tags?: { tag: { name: string } }[];
  };
  interviewMeta: {
    article_type: string;
    series_slug?: string | null;
    vol_number?: number | null;
    area?: string | null;
    dialogue_data?: unknown;
    profile_data?: unknown;
    faq_data?: unknown;
    photos?: unknown;
    writer_note?: unknown;
    seo_keywords?: string | null;
  } | null;
  castLinks?: {
    cast_id?: string | null;
    cast_name: string;
    cast_name_romaji?: string | null;
    role: string;
    display_order: number;
  }[];
}

export default async function InterviewArticleUI({
  article,
  interviewMeta,
  castLinks,
}: InterviewArticleUIProps) {
  const dialogueData = interviewMeta?.dialogue_data as { sections: DialogueSection[] } | undefined;
  const profileDataRaw = interviewMeta?.profile_data as any | undefined;
  const faqData = interviewMeta?.faq_data as { items: FaqItem[] } | undefined;
  const photos = (interviewMeta?.photos ?? {}) as PhotoData;
  const photosAny = photos as any;
  const writerNote = interviewMeta?.writer_note as string[] | string | undefined;

  // DBからキャストの公式画像を引いてくる
  const castIds = castLinks?.map((c) => c.cast_id).filter(Boolean) as string[];
  const castPhotoMap = new Map<string, string>();
  const castNameToIdMap = new Map<string, string>();

  if (castLinks) {
    for (const cl of castLinks) {
      if (cl.cast_id && cl.cast_name) {
        castNameToIdMap.set(cl.cast_name, cl.cast_id);
      }
    }
  }

  const RETIRED_FALLBACK_IMAGE = '/strawberry-bunny.png';
  const castStoreSlugMap = new Map<string, string>();
  const castSlugMap = new Map<string, string>();
  const castActiveMap = new Map<string, boolean>();

  if (castIds && castIds.length > 0) {
    const casts = await prisma.cast.findMany({
      where: { id: { in: castIds } },
      select: {
        id: true,
        slug: true,
        is_active: true,
        main_image_url: true,
        image_url: true,
        memberships: { select: { store: { select: { slug: true } } } },
      },
    });
    for (const c of casts) {
      castActiveMap.set(c.id, c.is_active);
      if (c.is_active) {
        castPhotoMap.set(c.id, c.main_image_url || c.image_url || '');
      }
      if (c.slug) {
        castSlugMap.set(c.id, c.slug);
      }
      if (c.memberships && c.memberships.length > 0 && c.memberships[0].store?.slug) {
        castStoreSlugMap.set(c.id, c.memberships[0].store.slug);
      }
    }
  }

  // cast_id が紐付いているキャストが1名以上おり、全員が退店済み（is_active=false またはDB未存在）か判定
  const isPrimaryCastRetired =
    castIds.length > 0 && castIds.every((id) => castActiveMap.get(id) !== true);

  console.log('[DEBUG InterviewArticleUI] castLinks:', JSON.stringify(castLinks, null, 2));
  console.log('[DEBUG InterviewArticleUI] castIds:', castIds);
  console.log('[DEBUG InterviewArticleUI] castNameToIdMap:', Array.from(castNameToIdMap.entries()));
  console.log('[DEBUG InterviewArticleUI] castPhotoMap:', Array.from(castPhotoMap.entries()));

  // ✅ DBに保存されている profile_data の形式（配列、オブジェクト、または { fields: [...] }）を判別し、安全に CastProfileData[] に正規化します。
  const profileList: CastProfileData[] = [];
  if (profileDataRaw) {
    if (Array.isArray(profileDataRaw)) {
      // 1. 複数キャスト（座談会など）の配列データの場合
      profileList.push(...profileDataRaw);
    } else if (profileDataRaw.fields && Array.isArray(profileDataRaw.fields)) {
      // 2. 単一キャスト用の独自項目項目リスト { fields: [...] } の場合、キャストリンクとマージする
      const primaryCast = castLinks && castLinks.length > 0 ? castLinks[0] : null;
      if (primaryCast) {
        const primaryCastId = (primaryCast as any).cast_id as string | undefined;
        const primaryRetired = primaryCastId ? castActiveMap.get(primaryCastId) !== true : false;
        // cast_idがあればそれを、なければcast_name_romajiをslugとして利用する
        const castSlug = primaryCastId || primaryCast.cast_name_romaji || '';
        const areaSlug =
          interviewMeta?.area === '福岡'
            ? 'fukuoka'
            : interviewMeta?.area === '横浜'
              ? 'yokohama'
              : 'fukuoka';
        const profileUrl =
          !primaryRetired && castSlug ? `/store/${areaSlug}/cast/${castSlug}` : undefined;

        // 退店済みキャストは写真非公開とし、いちごちゃん画像に差し替える
        const officialPhotoUrl = primaryCastId ? castPhotoMap.get(primaryCastId) : undefined;
        const photosData = photos as any;
        const fallbackPhotoUrl =
          photosData?.fullbody?.url ||
          photosData?.saiphoto1?.url ||
          photosData?.saiphoto2?.url ||
          photosData?.saiphoto3?.url;
        const mainPhotoUrl = primaryRetired
          ? RETIRED_FALLBACK_IMAGE
          : officialPhotoUrl || fallbackPhotoUrl;

        profileList.push({
          name: primaryCast.cast_name || '',
          name_romaji: primaryCast.cast_name_romaji || undefined,
          area: interviewMeta?.area || undefined,
          attributes: profileDataRaw.fields.map((f: any) => ({
            label: f.label || f.key,
            value: f.value,
          })),
          icon_url: mainPhotoUrl,
          profile_url: profileUrl,
          isRetired: primaryRetired,
        });
      }
    } else if (profileDataRaw.name) {
      // 3. 通常の name を持った単一キャストオブジェクトの場合
      const singleProfile = profileDataRaw as CastProfileData;
      profileList.push(
        isPrimaryCastRetired
          ? {
              ...singleProfile,
              icon_url: RETIRED_FALLBACK_IMAGE,
              profile_url: undefined,
              isRetired: true,
            }
          : singleProfile,
      );
    }
  }
  const rawWriterNote = interviewMeta?.writer_note as any;
  let writerNoteList: string[] = [];
  if (rawWriterNote) {
    if (Array.isArray(rawWriterNote)) {
      writerNoteList = rawWriterNote.map((item) =>
        typeof item === 'object' && item !== null
          ? item.note || item.text || JSON.stringify(item)
          : String(item),
      );
    } else if (typeof rawWriterNote === 'object' && rawWriterNote !== null) {
      writerNoteList = [rawWriterNote.note || rawWriterNote.text || JSON.stringify(rawWriterNote)];
    } else if (typeof rawWriterNote === 'string') {
      writerNoteList = [rawWriterNote];
    }
  }

  // ✅ speaker_name と speaker タイプからアイコンURLを解決するヘルパー
  const resolveIconUrl = (
    speakerType: string | undefined,
    speakerName: string | undefined,
    itemIconUrl: string | undefined,
  ): string | undefined => {
    // 1. アイテムに直接 icon_url が設定されていればそれを優先
    if (itemIconUrl) return itemIconUrl;
    if (!speakerName) return undefined;

    // 2. インタビュアー（スタッフ）の場合: photos.staff_photos[speakerName]
    if (speakerType === 'interviewer' || speakerType === 'staff') {
      return photosAny?.staff_photos?.[speakerName] ?? undefined;
    }

    // 3. キャスト側: DBから取得した公式アイコン画像を最優先
    // speakerType が castId に一致するか確認
    let castId = speakerType && castPhotoMap.has(speakerType) ? speakerType : undefined;

    const isNameMatch = (a: string | undefined, b: string | undefined): boolean => {
      if (!a || !b) return false;
      if (a === b || a.includes(b) || b.includes(a)) return true;
      const extractKana = (s: string) => {
        const match = s.match(/[（\(](.*?)[）\)]/);
        const text = match ? match[1] : s;
        return text.replace(/[\u3041-\u3096]/g, (m) => String.fromCharCode(m.charCodeAt(0) + 0x60));
      };
      const normA = extractKana(a);
      const normB = extractKana(b);
      return !!(
        normA &&
        normB &&
        (normA === normB || normA.includes(normB) || normB.includes(normA))
      );
    };

    // 見つからなければ名前で完全一致または部分一致・よみがな一致を試みる
    if (!castId && speakerName) {
      castId = castNameToIdMap.get(speakerName);
      if (!castId) {
        castId = Array.from(castNameToIdMap.entries()).find(([name]) =>
          isNameMatch(name, speakerName),
        )?.[1];
      }
    }

    if (castId) {
      // 退店済みキャストは写真非公開とし、いちごちゃん画像を使用
      if (castActiveMap.get(castId) !== true) {
        return RETIRED_FALLBACK_IMAGE;
      }
      const officialUrl = castPhotoMap.get(castId);
      if (officialUrl) {
        console.log(
          `[DEBUG InterviewArticleUI] resolveIconUrl for ${speakerName}: using officialUrl`,
          officialUrl,
        );
        return officialUrl;
      }
    }

    if (isPrimaryCastRetired) {
      return RETIRED_FALLBACK_IMAGE;
    }

    // 4. フォールバック: photos.fullbody > saiphoto1 > saiphoto2 の順で探す
    const fallbackUrl =
      photosAny?.fullbody?.url ||
      photosAny?.saiphoto1?.url ||
      photosAny?.saiphoto2?.url ||
      photosAny?.saiphoto3?.url ||
      undefined;
    console.log(
      `[DEBUG InterviewArticleUI] resolveIconUrl for ${speakerName}: using fallbackUrl`,
      fallbackUrl,
    );
    return fallbackUrl;
  };

  // ✅ スピーカー表示名をキャストの正式名（例: 青空（せいら））に昇格するヘルパー
  const resolveSpeakerName = (
    speakerType: string | undefined,
    speakerName: string | undefined,
  ): string | undefined => {
    if (!speakerName) return undefined;
    if (speakerType === 'interviewer' || speakerType === 'staff') return speakerName;

    if (speakerName === 'セイラ' || speakerName === 'せいら' || speakerName === '青空') {
      const seiraCast = castLinks?.find(
        (c) => c.cast_name.includes('せいら') || c.cast_name.includes('青空'),
      );
      if (seiraCast && seiraCast.cast_name) return seiraCast.cast_name;
      return '青空（せいら）';
    }

    if (castLinks && castLinks.length > 0) {
      const isNameMatch = (a: string | undefined, b: string | undefined): boolean => {
        if (!a || !b) return false;
        if (a === b || a.includes(b) || b.includes(a)) return true;
        const extractKana = (s: string) => {
          const match = s.match(/[（\(](.*?)[）\)]/);
          const text = match ? match[1] : s;
          return text.replace(/[\u3041-\u3096]/g, (m) =>
            String.fromCharCode(m.charCodeAt(0) + 0x60),
          );
        };
        const normA = extractKana(a);
        const normB = extractKana(b);
        return !!(
          normA &&
          normB &&
          (normA === normB || normA.includes(normB) || normB.includes(normA))
        );
      };

      const matchedCast = castLinks.find(
        (c) =>
          isNameMatch(c.cast_name, speakerName) ||
          isNameMatch(c.cast_name_romaji || undefined, speakerName),
      );
      if (matchedCast && matchedCast.cast_name) {
        return matchedCast.cast_name;
      }
    }
    return speakerName;
  };

  const publishedDate = article.published_at ?? article.created_at;
  const dateStr = publishedDate.toLocaleDateString('ja-JP', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div style={{ background: '#FAFAF8', minHeight: '100vh' }}>
      {/* ヒーローエリア */}
      <div style={{ maxWidth: 720, margin: '0 auto', padding: '24px 20px 0' }}>
        {/* シリーズ・巻数バッジ */}
        {interviewMeta?.series_slug && (
          <div className="mb-4 flex flex-wrap gap-2">
            <span
              className="rounded-full px-3 py-1 text-xs font-bold text-white"
              style={{ background: '#E8567A' }}
            >
              {interviewMeta.article_type === 'roundtable'
                ? '座談会'
                : interviewMeta.article_type === 'feature'
                  ? '特集'
                  : 'キャストインタビュー'}
              {interviewMeta.vol_number != null && ` vol.${interviewMeta.vol_number}`}
            </span>
            {interviewMeta.area && (
              <span
                className="rounded-full border px-3 py-1 text-xs font-medium"
                style={{ borderColor: '#E8567A', color: '#E8567A' }}
              >
                {interviewMeta.area}エリア
              </span>
            )}
          </div>
        )}

        {/* タイトル */}
        <h1
          className="mb-4 font-serif text-2xl font-bold leading-snug"
          style={{ color: '#1a1a1a', letterSpacing: '-0.3px' }}
        >
          {article.title}
        </h1>

        {/* リード文 */}
        {article.excerpt && (
          <p className="mb-5 text-sm leading-loose" style={{ color: '#555' }}>
            {article.excerpt}
          </p>
        )}

        {/* メタ情報バー */}
        <div
          className="mb-10 flex items-center justify-between border-y py-3 text-xs"
          style={{ borderColor: '#E8E5DE', color: '#888' }}
        >
          <span>{dateStr}</span>
          <div className="flex flex-wrap gap-1">
            {article.tags?.map(({ tag }) => (
              <span
                key={tag.name}
                className="rounded-full px-2 py-0.5 text-[10px]"
                style={{ background: '#F9D1DA', color: '#E8567A' }}
              >
                #{tag.name}
              </span>
            ))}
          </div>
        </div>

        {/* サムネイル（退店キャストの場合は個人写真を非表示にし、いちごちゃんのテンプレート画像を表示） */}
        {isPrimaryCastRetired ? (
          <div
            className="mb-10 flex flex-col items-center justify-center rounded-2xl border px-6 py-10 text-center shadow-sm"
            style={{
              background: 'linear-gradient(135deg, #FFF0F3 0%, #FFF8FA 50%, #FFF0F3 100%)',
              borderColor: '#F9D1DA',
            }}
          >
            <img
              src={RETIRED_FALLBACK_IMAGE}
              alt="ストロベリーボーイズ公式マスコット いちごちゃん"
              className="h-40 w-40 object-contain drop-shadow-sm sm:h-48 sm:w-48"
            />
            <p className="mt-4 rounded-full bg-white/80 px-4 py-1 text-xs font-bold text-[#9E3355] shadow-sm">
              ※こちらのセラピストは卒業（退店）しているため、写真を非公開としています
            </p>
          </div>
        ) : article.thumbnail_url ? (
          <div className="mb-10 overflow-hidden rounded-2xl shadow-md">
            <img
              src={article.thumbnail_url}
              alt={article.title}
              className="w-full object-cover"
              style={{ maxHeight: 420 }}
            />
          </div>
        ) : null}
      </div>

      {/* 記事本文 */}
      <div style={{ maxWidth: 720, margin: '0 auto', padding: '0 20px 60px' }}>
        {/* ダイアログセクション */}
        {dialogueData?.sections?.map((section, si) => (
          <div key={si} className="mb-10">
            {section.heading && (
              <h2
                className="mb-6 border-l-4 pl-4 font-serif text-lg font-bold"
                style={{
                  borderColor: '#E8567A',
                  color: '#1a1a1a',
                }}
              >
                {section.heading}
              </h2>
            )}

            <div className="space-y-5">
              {section.items.map((item, ii) => {
                if (item.type === 'dialogue' && item.text) {
                  return (
                    <DialogueBubble
                      key={ii}
                      speaker={(item.speaker ?? 'cast') as SpeakerType}
                      speakerName={resolveSpeakerName(item.speaker, item.speaker_name)}
                      iconUrl={resolveIconUrl(item.speaker, item.speaker_name, item.icon_url)}
                      text={item.text}
                    />
                  );
                }

                if (item.type === 'narration' && item.text) {
                  return (
                    <p key={ii} className="px-2 text-sm leading-loose" style={{ color: '#555' }}>
                      {item.text}
                    </p>
                  );
                }

                if (item.type === 'editor_note' && item.text) {
                  return (
                    <div
                      key={ii}
                      className="rounded-xl px-4 py-3 text-sm italic leading-loose"
                      style={{ background: '#F7F5F0', color: '#888' }}
                    >
                      📝 {item.text}
                    </div>
                  );
                }

                if (
                  ((item as any).type === 'photo' || (item as any).type === 'image') &&
                  item.photo_key
                ) {
                  // 退店済みキャストの個人写真は本文中でも非表示にする
                  if (isPrimaryCastRetired) return null;
                  const photo = photos[item.photo_key] as any;
                  if (!photo) return null;

                  // ペアレイアウト（横並び）の処理
                  if (photo.layout === 'pair' && Array.isArray(photo.images)) {
                    return (
                      <div key={ii} className="my-8 grid grid-cols-2 gap-3">
                        {photo.images.map((img: any, idx: number) => (
                          <figure key={idx}>
                            <img
                              src={img.url || img.filename}
                              alt={img.alt ?? ''}
                              className="aspect-[4/5] w-full rounded-xl object-cover shadow-sm"
                            />
                            {img.caption && (
                              <figcaption
                                className="mt-2 text-[10px] leading-relaxed"
                                style={{ color: '#9ca3af' }}
                              >
                                {img.caption}
                              </figcaption>
                            )}
                          </figure>
                        ))}
                      </div>
                    );
                  }

                  // 通常の1枚表示
                  return (
                    <figure key={ii} className="my-8">
                      <img
                        src={photo.url || photo.filename}
                        alt={photo.alt ?? ''}
                        className={`w-full rounded-xl object-cover shadow-sm ${
                          photo.layout === 'portrait' ? 'mx-auto max-w-[400px]' : ''
                        }`}
                      />
                      {photo.caption && (
                        <figcaption
                          className="mt-2 text-center text-xs"
                          style={{ color: '#9ca3af' }}
                        >
                          {photo.caption}
                        </figcaption>
                      )}
                    </figure>
                  );
                }

                return null;
              })}
            </div>
          </div>
        ))}

        {/* プロフィールカード */}
        {profileList.length > 0 && (
          <div className="mt-12">
            <h2 className="mb-5 font-serif text-lg font-bold" style={{ color: '#1a1a1a' }}>
              出演キャスト
            </h2>
            <div className={`grid gap-4 ${profileList.length > 1 ? 'sm:grid-cols-2' : ''}`}>
              {profileList.map((cast, i) => (
                <ProfileCard key={i} cast={cast} />
              ))}
            </div>
          </div>
        )}

        {/* FAQ */}
        {faqData?.items && <FAQSection items={faqData.items} />}

        {/* ライター後記（writer_note JSON がある場合はそれを優先、なければ author_name） */}
        {(writerNoteList.length > 0 || article.author_name) && (
          <div className="mt-12 rounded-2xl p-6" style={{ background: '#FFF0F3' }}>
            <p className="mb-3 text-[11px] font-bold tracking-widest" style={{ color: '#E8567A' }}>
              WRITER&apos;S NOTE
            </p>
            {writerNoteList.length > 0 ? (
              <div className="space-y-4 text-sm leading-loose text-[#333]">
                {writerNoteList.map((note, i) => (
                  <p key={i}>{note}</p>
                ))}
                {article.author_name && (
                  <p className="pt-2 text-right font-bold">— {article.author_name}</p>
                )}
              </div>
            ) : (
              <p className="text-sm font-bold" style={{ color: '#1a1a1a' }}>
                {article.author_name}
              </p>
            )}
          </div>
        )}

        {/* CTA */}
        <div
          className="mt-12 rounded-2xl p-6 text-center"
          style={{ background: 'linear-gradient(135deg, #FFF0F3, #FFF8FA)' }}
        >
          <p className="mb-2 text-[11px] font-bold tracking-widest" style={{ color: '#E8567A' }}>
            RESERVATION
          </p>
          <p className="mb-5 text-sm leading-relaxed" style={{ color: '#555' }}>
            {isPrimaryCastRetired
              ? '現在在籍中のセラピスト一覧を見る'
              : castLinks && castLinks.length > 0
                ? `${castLinks[0].cast_name}に会いに行く`
                : 'キャストのプロフィールを見る'}
          </p>
          <a
            href={
              isPrimaryCastRetired
                ? `/store/${interviewMeta?.area === '横浜' ? 'yokohama' : 'fukuoka'}/cast-list`
                : castLinks && castLinks.length > 0 && castLinks[0].cast_id
                  ? `/store/${castStoreSlugMap.get(castLinks[0].cast_id) || 'fukuoka'}/cast/${castSlugMap.get(castLinks[0].cast_id) || castLinks[0].cast_id}#reservation`
                  : '/store/fukuoka'
            }
            className="inline-block rounded-full px-8 py-3 text-sm font-bold text-white shadow-md transition-opacity hover:opacity-80"
            style={{ background: '#E8567A' }}
          >
            {isPrimaryCastRetired ? '在籍セラピスト一覧を見る →' : 'ご予約・お問い合わせはこちら →'}
          </a>
        </div>

        {/* cta_data 動的リンクカード群（存在する場合のみ3カラム/モバイル1カラムで出力） */}
        {(() => {
          const ctaDataAny = (interviewMeta as any)?.cta_data;
          const links = ctaDataAny?.links;
          if (!links || !Array.isArray(links) || links.length === 0) return null;

          return (
            <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
              {links.map((link: any, idx: number) => (
                <a
                  key={idx}
                  href={link.href}
                  className="flex flex-col justify-between rounded-xl border border-rose-100 bg-white p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-rose-300 hover:shadow-md"
                >
                  <div>
                    <span className="mb-1 block text-xs font-bold text-rose-500">{link.label}</span>
                    <p className="text-xs leading-relaxed text-gray-600">{link.description}</p>
                  </div>
                  <span className="mt-3 block text-right text-[11px] font-bold text-rose-400">
                    詳しく見る →
                  </span>
                </a>
              ))}
            </div>
          );
        })()}

        {/* 関連記事（同店舗の他インタビュー2件） & インタビュー一覧へ戻るナビゲーション */}
        {(() => {
          const areaName = interviewMeta?.area || '福岡';
          const currentStoreSlug =
            areaName === '福岡'
              ? 'fukuoka'
              : areaName === '横浜'
                ? 'yokohama'
                : areaName.toLowerCase();
          return (
            <InterviewBottomNav
              currentStoreSlug={currentStoreSlug}
              currentArticleSlug={(article as any).slug}
            />
          );
        })()}
      </div>
    </div>
  );
}

async function InterviewBottomNav({
  currentStoreSlug,
  currentArticleSlug,
}: {
  currentStoreSlug: string;
  currentArticleSlug?: string;
}) {
  const { articles: rawArticles } = await getInterviewArticles({ area: currentStoreSlug });
  const relatedArticles = (rawArticles || [])
    .filter((a): a is NonNullable<typeof a> => a !== null && a.slug !== currentArticleSlug)
    .slice(0, 2);

  return (
    <div className="mt-14 border-t border-slate-200 pt-10">
      {/* 他のインタビュー記事（関連記事2件） */}
      {relatedArticles.length > 0 && (
        <div className="mb-10">
          <h3 className="mb-4 font-serif text-base font-bold text-slate-800">
            他のセラピストインタビュー
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            {relatedArticles.map((rel) => {
              const relMeta = rel.interview_meta as any;
              const relCastLink = relMeta?.cast_links?.[0];
              const relCastName = relCastLink?.cast_name || 'セラピスト';
              const relCastSlug =
                relCastLink?.cast_id || relCastLink?.cast_name_romaji || 'unknown';
              const relUrl = `/store/${currentStoreSlug}/interview/${relCastSlug}/${rel.slug}`;

              return (
                <Link
                  key={rel.id}
                  href={relUrl}
                  className="group flex gap-3 overflow-hidden rounded-xl border border-slate-100 bg-white p-3 shadow-sm transition-transform hover:-translate-y-0.5"
                >
                  <div className="relative h-20 w-24 flex-shrink-0 overflow-hidden rounded-lg bg-slate-100">
                    {rel.thumbnail_url ? (
                      <img
                        src={rel.thumbnail_url}
                        alt={rel.title}
                        className="h-full w-full object-cover transition-transform group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-rose-50 text-[10px] font-bold text-rose-300">
                        INTERVIEW
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col justify-between py-0.5 text-left">
                    <div>
                      <span className="text-[11px] font-bold text-rose-500">{relCastName}</span>
                      <h4 className="line-clamp-2 text-xs font-bold leading-snug text-slate-800 transition-colors group-hover:text-rose-600">
                        {rel.title}
                      </h4>
                    </div>
                    <span className="text-[10px] font-semibold text-slate-400">続きを読む →</span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* インタビュー一覧へ戻るボタン */}
      <div className="text-center">
        <Link
          href={`/store/${currentStoreSlug}/interview`}
          className="inline-flex items-center rounded-full border border-rose-400 bg-white px-6 py-2.5 text-xs font-bold text-rose-500 shadow-sm transition-all hover:scale-105 hover:bg-rose-50"
        >
          ← インタビュー一覧へ戻る
        </Link>
      </div>
    </div>
  );
}
