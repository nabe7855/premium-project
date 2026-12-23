'use client';
import CastCard from '@/components/sections/diary/CastCard';
import DiaryCard from '@/components/sections/diary/DiaryCard';
import { getStoreBySlug } from '@/lib/actions/reservation';
import { getDiaryPostsByCastId } from '@/lib/diary/getDiaryPostsByCastId';
import { supabase } from '@/lib/supabaseClient';
import type { PostType } from '@/types/diary';
import { ArrowLeft, Calendar } from 'lucide-react';
import Link from 'next/link';
import React, { useEffect, useState } from 'react';

interface CastDiaryContentProps {
  slug: string;
  castName: string;
}

const CastDiaryContent: React.FC<CastDiaryContentProps> = ({ slug, castName }) => {
  const [castPosts, setCastPosts] = useState<PostType[]>([]);
  const [castInfo, setCastInfo] = useState<any>(null);
  const [sortBy, setSortBy] = useState('newest');
  const [isLoading, setIsLoading] = useState(true);

  const decodedCastName = castName ? decodeURIComponent(castName) : '';

  useEffect(() => {
    const fetchData = async () => {
      if (!decodedCastName) {
        setIsLoading(false);
        return;
      }
      setIsLoading(true);
      try {
        const dbStore = await getStoreBySlug(slug);
        let castData: {
          id: string;
          name: string;
          slug: string | null;
          image_url: string | null;
          main_image_url: string | null;
          is_active: boolean | null;
        } | null = null;
        let castError: any = null;

        if (dbStore?.id) {
          const { data, error } = await supabase
            .from('casts')
            .select(
              'id, name, slug, image_url, main_image_url, is_active, cast_store_memberships!inner(store_id)',
            )
            .eq('name', decodedCastName)
            .eq('is_active', true)
            .eq('cast_store_memberships.store_id', dbStore.id)
            .limit(1);
          castData = data?.[0] ?? null;
          castError = error;
        } else {
          const { data, error } = await supabase
            .from('casts')
            .select('id, name, slug, image_url, main_image_url, is_active')
            .eq('name', decodedCastName)
            .eq('is_active', true)
            .limit(1);
          castData = data?.[0] ?? null;
          castError = error;
        }

        if (castError || !castData) {
          setIsLoading(false);
          return;
        }

        const formattedCastInfo = {
          id: castData.id,
          slug: castData.slug,
          storeSlug: slug,
          storeId: dbStore?.id,
          name: castData.name,
          avatar: castData.main_image_url || castData.image_url || '/images/avatar-placeholder.png',
          status: 'available',
          postsThisMonth: 0,
          totalLikes: 0,
          lastPost: '2日前',
        };

        const posts = await getDiaryPostsByCastId(castData.id, slug);
        formattedCastInfo.postsThisMonth = posts.filter((post) => {
          const postDate = new Date(post.date);
          const now = new Date();
          return (
            postDate.getMonth() === now.getMonth() && postDate.getFullYear() === now.getFullYear()
          );
        }).length;
        formattedCastInfo.totalLikes = posts.reduce(
          (sum, post) => sum + (post.reactions.likes || 0),
          0,
        );

        setCastInfo(formattedCastInfo);
        setCastPosts(posts);
      } catch (error) {
        console.error('❌ Error fetching cast diary data:', error);
      } finally {
        setIsLoading(false);
      }
    };
    fetchData();
  }, [decodedCastName, slug]);

  const sortedPosts = [...castPosts].sort((a, b) => {
    if (sortBy === 'newest') return new Date(b.date).getTime() - new Date(a.date).getTime();
    if (sortBy === 'popular') {
      const aTotal = Object.values(a.reactions).reduce((acc, val) => acc + val, 0);
      const bTotal = Object.values(b.reactions).reduce((acc, val) => acc + val, 0);
      return bTotal - aTotal;
    }
    return 0;
  });

  if (isLoading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="h-12 w-12 animate-spin rounded-full border-4 border-pink-500 border-t-transparent"></div>
      </div>
    );
  }

  if (!castInfo) {
    return (
      <div className="flex min-h-[400px] items-center justify-center px-4">
        <div className="text-center">
          <p className="mb-4 text-gray-600">キャストが見つかりません</p>
          <Link
            href={`/store/${slug}/diary`}
            className="rounded-lg bg-pink-500 px-6 py-2 text-white hover:bg-pink-600"
          >
            日記一覧に戻る
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-3 py-4 sm:px-4 sm:py-6 md:py-8">
      <nav className="mb-4 text-xs text-gray-600 sm:mb-6 sm:text-sm">
        <Link href="/" className="hover:text-pink-600">
          Home
        </Link>
        <span className="mx-1 sm:mx-2">{'>'}</span>
        <Link href={`/store/${slug}/diary`} className="hover:text-pink-600">
          写メ日記
        </Link>
        <span className="mx-1 sm:mx-2">{'>'}</span>
        <span>{decodedCastName}の日記</span>
      </nav>

      <div className="mb-4 sm:mb-6">
        <Link
          href={`/store/${slug}/diary`}
          className="inline-flex items-center gap-1 text-sm text-gray-600 transition-colors hover:text-pink-600"
        >
          <ArrowLeft size={16} />
          日記一覧に戻る
        </Link>
      </div>

      <div className="mb-6 sm:mb-8">
        <div className="rounded-xl bg-gradient-to-r from-pink-100 to-pink-50 p-4 sm:p-6 md:p-8">
          <div className="mb-4 text-center">
            <h1 className="mb-2 text-xl font-bold text-gray-800 sm:text-2xl md:text-3xl">
              {decodedCastName}の写メ日記
            </h1>
            <p className="font-serif text-sm text-gray-600 sm:text-base">
              {decodedCastName}が綴る、特別な日常の記録
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 text-center sm:gap-4">
            <div className="rounded-lg bg-white/70 p-2 sm:p-3">
              <div className="text-lg font-bold sm:text-xl md:text-2xl">{castPosts.length}</div>
              <div className="text-xs text-gray-600 sm:text-sm">投稿数</div>
            </div>
            <div className="rounded-lg bg-white/70 p-2 sm:p-3">
              <div className="text-lg font-bold sm:text-xl md:text-2xl">
                {castInfo.postsThisMonth}
              </div>
              <div className="text-xs text-gray-600 sm:text-sm">今月の投稿</div>
            </div>
          </div>
        </div>
      </div>

      <div className="mb-6 sm:mb-8">
        <CastCard cast={castInfo} expanded />
      </div>

      <div className="mb-4 flex flex-col justify-between gap-3 sm:mb-6 sm:flex-row sm:items-center">
        <h2 className="text-lg font-bold text-gray-800 sm:text-xl">
          {decodedCastName}の日記一覧 ({castPosts.length}件)
        </h2>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="rounded-lg border border-pink-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-pink-500"
        >
          <option value="newest">新着順</option>
          <option value="popular">人気順</option>
        </select>
      </div>

      {sortedPosts.length > 0 ? (
        <div className="mb-6 grid grid-cols-1 gap-4 sm:mb-8 sm:grid-cols-2 lg:grid-cols-3">
          {sortedPosts.map((post) => (
            <DiaryCard key={post.id} post={post} />
          ))}
        </div>
      ) : (
        <div className="py-8 text-center sm:py-12">
          <div className="rounded-xl border border-pink-100 bg-white p-6 text-center shadow-sm sm:p-8">
            <Calendar className="mx-auto mb-3 text-gray-400" size={32} />
            <h3 className="mb-2 text-lg font-bold">まだ日記がありません</h3>
            <p className="mb-4 text-sm text-gray-600">
              {decodedCastName}の最初の日記をお待ちください
            </p>
            <Link
              href={`/store/${slug}/diary`}
              className="inline-flex items-center gap-2 rounded-lg bg-pink-500 px-4 py-2 text-white"
            >
              他の日記を見る
            </Link>
          </div>
        </div>
      )}
    </div>
  );
};

export default CastDiaryContent;
