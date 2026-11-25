import React from 'react';
import Icon from '../common/Icon';

export interface BlogWriteViewProps {
  styles: any;
  blogTitleInput: string;
  setBlogTitleInput: (v: string) => void;
  blogListInput: string;
  setBlogListInput: (v: string) => void;
  blogContentInput: string;
  setBlogContentInput: (v: string) => void;
  handleBlogSubmit: () => void;
}

export const BlogWriteView: React.FC<BlogWriteViewProps> = ({
  styles,
  blogTitleInput,
  setBlogTitleInput,
  blogListInput,
  setBlogListInput,
  blogContentInput,
  setBlogContentInput,
  handleBlogSubmit,
}) => (
  <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
    <div className="max-w-2xl mx-auto space-y-4">
      <h2 className="text-xl font-black flex items-center gap-2"><Icon name="Edit3" /> ブログを書く</h2>
      <div className={`${styles.bgCard} p-6 rounded-3xl border ${styles.borderMain} space-y-4`}>
        <input
          value={blogTitleInput}
          onChange={(e) => setBlogTitleInput(e.target.value)}
          placeholder="タイトルを入力してください"
          className={`w-full p-4 text-lg font-bold rounded-2xl ${styles.bgInput} outline-none border focus:border-purple-500`}
        />
        <input
          value={blogListInput}
          onChange={(e) => setBlogListInput(e.target.value)}
          placeholder="リスト名・シリーズ名（任意）"
          className={`w-full p-3 text-sm font-bold rounded-xl ${styles.bgInput} outline-none border focus:border-purple-500`}
        />
        <div className="relative">
          <textarea
            value={blogContentInput}
            onChange={(e) => setBlogContentInput(e.target.value)}
            placeholder="内容を自由に書きましょう (最大30,000文字)"
            className={`w-full p-4 min-h-[400px] text-sm leading-relaxed rounded-2xl ${styles.bgInput} outline-none border focus:border-purple-500 resize-none font-medium`}
          />
          <div className={`absolute bottom-3 right-4 text-[10px] font-mono ${blogContentInput.length > 30000 ? 'text-red-500' : 'text-slate-400'}`}>
            {blogContentInput.length.toLocaleString()} / 30,000
          </div>
        </div>
        <button
          onClick={handleBlogSubmit}
          disabled={blogContentInput.length > 30000}
          className="w-full py-4 bg-purple-600 hover:bg-purple-750 text-white rounded-2xl font-black shadow-lg shadow-purple-500/20 transition-all active:scale-95 disabled:opacity-50 disabled:active:scale-100"
        >
          ブログを投稿する
        </button>
      </div>
    </div>
  </div>
);

export interface BlogViewProps {
  theme: string;
  styles: any;
  loginUser: any;
  isAdmin: boolean;
  blogs: any[];
  selectedBlog: any;
  setSelectedBlog: (b: any) => void;
  blogTab: 'latest' | 'recommended' | 'lists';
  setBlogTab: (t: 'latest' | 'recommended' | 'lists') => void;
  selectedBlogList: string;
  setSelectedBlogList: (l: string) => void;
  blogSearchQuery: string;
  setBlogSearchQuery: (q: string) => void;
  blogCommentInput: string;
  setBlogCommentInput: (v: string) => void;
  onWriteBlog: () => void;
  openEditBlog: (blog: any) => void;
  handleDeleteBlog: (blogId: string) => void;
  handleLikeBlog: (blogId: string, likes: any) => void;
  handleAddBlogComment: (blogId: string, comments: any[]) => void;
  handleDeleteBlogComment: (blogId: string, comments: any[], commentId: string) => void;
  onShareBlogToTweet: (blog: any) => void;
  renderAvatar: (userId: string, sizeClass: string) => React.ReactNode;
}

export const BlogView: React.FC<BlogViewProps> = ({
  theme,
  styles,
  loginUser,
  isAdmin,
  blogs,
  selectedBlog,
  setSelectedBlog,
  blogTab,
  setBlogTab,
  selectedBlogList,
  setSelectedBlogList,
  blogSearchQuery,
  setBlogSearchQuery,
  blogCommentInput,
  setBlogCommentInput,
  onWriteBlog,
  openEditBlog,
  handleDeleteBlog,
  handleLikeBlog,
  handleAddBlogComment,
  handleDeleteBlogComment,
  onShareBlogToTweet,
  renderAvatar,
}) => (
  <div className="flex-1 overflow-y-auto p-4 md:p-6">
    <div className="max-w-4xl mx-auto space-y-6">
      {selectedBlog ? (
        <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-300">
          <button onClick={() => setSelectedBlog(null)} className="flex items-center gap-1.5 text-xs font-black text-purple-600 hover:opacity-70 bg-transparent border-0 cursor-pointer">
            <Icon name="ArrowLeft" size={14} /> 一覧に戻る
          </button>
          <div className={`${styles.bgCard} p-8 rounded-3xl border ${styles.borderMain} shadow-sm space-y-6`}>
            <div className="space-y-2">
              {selectedBlog.listName && <div className="text-[10px] font-black text-purple-600 bg-purple-600/10 inline-block px-2 py-1 rounded-full">{selectedBlog.listName}</div>}
              <h1 className="text-3xl font-black leading-tight">{selectedBlog.title}</h1>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3 text-xs text-slate-500 font-bold">
                  {renderAvatar(selectedBlog.u, 'w-6 h-6 text-[8px]')}
                  <span>@{selectedBlog.u}</span>
                  <span>•</span>
                  <span>{new Date(selectedBlog.time).toLocaleString('ja-JP')}</span>
                </div>
                <div className="flex items-center gap-2">
                  {loginUser && loginUser.id === selectedBlog.u && (
                    <button onClick={() => openEditBlog(selectedBlog)} className="px-3 py-1.5 bg-purple-500/10 text-purple-600 dark:text-purple-400 hover:bg-purple-600 hover:text-white rounded-xl text-[10px] font-black transition border-0 cursor-pointer" title="ブログを編集">編集</button>
                  )}
                  {((loginUser && loginUser.id === selectedBlog.u) || isAdmin) && (
                    <button onClick={() => handleDeleteBlog(selectedBlog.id)} className="px-3 py-1.5 bg-rose-500/10 text-rose-500 hover:bg-rose-500 hover:text-white rounded-xl text-[10px] font-black transition border-0 cursor-pointer" title="ブログをFirestoreから完全削除">削除</button>
                  )}
                </div>
              </div>
            </div>
            <div className="h-[1px] bg-slate-100 dark:bg-slate-800" />
            <div className="text-sm leading-8 whitespace-pre-wrap font-medium">
              {selectedBlog.content}
            </div>

            <div className={`flex items-center justify-start gap-6 ${styles.textMuted} pt-5 border-t ${styles.borderMain} mt-1 text-xs font-semibold`}>
              <button onClick={() => handleLikeBlog(selectedBlog.id, selectedBlog.likes)} className={`flex items-center gap-1.5 transition-colors hover:text-pink-400 bg-transparent py-1 ${selectedBlog.likes && loginUser && selectedBlog.likes[loginUser.id] ? 'text-pink-500' : ''}`}>
                <Icon name="Heart" size={15} className={selectedBlog.likes && loginUser && selectedBlog.likes[loginUser.id] ? "fill-current" : ""} /> いいね <span className={`${theme === 'dark' ? 'bg-[#1e293b] text-[#38bdf8]' : 'bg-slate-100 text-purple-700'} text-[10px] px-2 py-0.5 rounded-full min-w-[18px]`}>{Object.keys(selectedBlog.likes || {}).length}</span>
              </button>
              <button className="flex items-center gap-1.5 transition-colors bg-transparent py-1 pointer-events-none">
                <Icon name="MessageSquare" size={15} /> コメント <span className={`${theme === 'dark' ? 'bg-[#1e293b] text-[#38bdf8]' : 'bg-slate-100 text-purple-700'} text-[10px] px-2 py-0.5 rounded-full min-w-[18px]`}>{selectedBlog.comments?.length || 0}</span>
              </button>
              <button onClick={() => onShareBlogToTweet(selectedBlog)} className="flex items-center gap-1.5 transition-colors hover:text-emerald-500 bg-transparent py-1">
                <Icon name="Repeat" size={15} /> シェア
              </button>
            </div>

            <div className="space-y-4 pt-6 border-t border-slate-100 dark:border-slate-800">
              <h3 className="font-black text-sm">コメント ({selectedBlog.comments?.length || 0})</h3>
              <div className="space-y-3">
                {(selectedBlog.comments || []).map((c: any) => (
                  <div key={c.id} className="flex gap-3 text-sm group/blogcomment">
                    {renderAvatar(c.u, 'w-8 h-8')}
                    <div className="flex-1 flex gap-2 items-start">
                      <div className={`p-3 rounded-2xl ${styles.bgInput} inline-block`}>
                        <div className="font-bold text-[10px] text-slate-500 mb-1 flex items-center gap-2">
                          <span>@{c.u}</span>
                          {c.time && <span className="text-[9px] text-slate-400 font-normal">{new Date(c.time).toLocaleString('ja-JP')}</span>}
                        </div>
                        <div className="font-medium whitespace-pre-wrap">{c.text}</div>
                      </div>
                      {(loginUser?.id === c.u || loginUser?.id === selectedBlog.u || isAdmin) && (
                        <button onClick={() => handleDeleteBlogComment(selectedBlog.id, selectedBlog.comments, c.id)} className="p-1.5 text-slate-400 hover:text-rose-500 opacity-0 group-hover/blogcomment:opacity-100 transition-opacity bg-transparent border-0 cursor-pointer" title="コメントを完全削除">
                          <Icon name="Trash2" size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              {loginUser && (
                <div className="flex gap-2 mt-4">
                  <input value={blogCommentInput} onChange={(e) => setBlogCommentInput(e.target.value)} placeholder="コメントを追加..." className={`flex-1 p-3 text-xs rounded-xl ${styles.bgInput} outline-none border focus:border-purple-500`} />
                  <button onClick={() => handleAddBlogComment(selectedBlog.id, selectedBlog.comments)} className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-black">送信</button>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-black flex items-center gap-2"><Icon name="BookOpen" /> ブログ</h2>
            <button onClick={onWriteBlog} className="p-2.5 bg-purple-600/10 text-purple-600 rounded-xl hover:bg-purple-600/20 transition-colors border-0 cursor-pointer">
              <Icon name="Edit3" size={20} />
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex p-1 bg-slate-100 dark:bg-slate-800/50 rounded-xl">
              {[
                { id: 'latest', label: '最新' },
                { id: 'recommended', label: 'おすすめ' },
                { id: 'lists', label: 'リスト' }
              ].map((t) => (
                <button key={t.id} onClick={() => { setBlogTab(t.id as any); setSelectedBlogList(''); }} className={`px-4 py-2 text-xs font-black rounded-lg transition ${blogTab === t.id ? 'bg-white dark:bg-slate-700 shadow-sm text-purple-600 dark:text-purple-400' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}>
                  {t.label}
                </button>
              ))}
            </div>
            <div className="relative flex-1">
              <Icon name="Search" size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={blogSearchQuery} onChange={(e) => setBlogSearchQuery(e.target.value)} placeholder="ブログを検索..." className={`w-full pl-9 pr-4 py-2.5 text-xs font-bold rounded-xl ${styles.bgInput} border focus:border-purple-500 outline-none`} />
            </div>
          </div>

          {blogTab === 'lists' && !selectedBlogList ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {Array.from(new Set(blogs.map((b) => b.listName).filter(Boolean))).map((listName: any) => (
                <div key={listName} onClick={() => setSelectedBlogList(listName)} className={`${styles.bgCard} p-5 rounded-2xl border ${styles.borderMain} hover:border-purple-400 cursor-pointer transition-all flex items-center justify-between group`}>
                  <div className="font-black text-sm group-hover:text-purple-600 transition-colors flex items-center gap-2"><Icon name="List" size={16} /> {listName}</div>
                  <div className="text-[10px] text-slate-500 font-bold bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded-full">{blogs.filter((b) => b.listName === listName).length}件</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-4">
              {selectedBlogList && (
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                  <h3 className="font-black text-sm text-purple-600">リスト: {selectedBlogList}</h3>
                  <button onClick={() => setSelectedBlogList('')} className="text-[10px] text-slate-500 font-bold hover:text-slate-700 bg-transparent border-0 cursor-pointer">← リスト一覧へ</button>
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                {(() => {
                  let filteredBlogs = [...blogs];
                  if (blogSearchQuery) filteredBlogs = filteredBlogs.filter((b) => b.title.toLowerCase().includes(blogSearchQuery.toLowerCase()) || b.content.toLowerCase().includes(blogSearchQuery.toLowerCase()));
                  if (selectedBlogList) filteredBlogs = filteredBlogs.filter((b) => b.listName === selectedBlogList);
                  if (blogTab === 'recommended') filteredBlogs = filteredBlogs.sort((a, b) => Object.keys(b.likes || {}).length - Object.keys(a.likes || {}).length);
                  return filteredBlogs.length === 0 ? (
                    <div className="sm:col-span-2 py-20 text-center text-slate-400 font-black text-sm">ブログがありません</div>
                  ) : (
                    filteredBlogs.map((blog) => (
                      <div
                        key={blog.id}
                        onClick={() => setSelectedBlog(blog)}
                        className={`${styles.bgCard} p-5 rounded-2xl border ${styles.borderMain} hover:border-purple-400 cursor-pointer transition-all hover:shadow-lg group flex flex-col`}
                      >
                        {blog.listName && <div className="text-[9px] font-black text-purple-500 mb-1">{blog.listName}</div>}
                        <h3 className="font-black text-sm mb-3 line-clamp-2 group-hover:text-purple-600 transition-colors">{blog.title}</h3>
                        <div className="flex items-center justify-between mt-auto pt-2">
                          <div className="flex items-center gap-2 text-[10px] text-slate-500 font-bold">
                            {renderAvatar(blog.u, 'w-5 h-5 text-[7px]')}
                            <span className="truncate max-w-[80px]">@{blog.u}</span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-[9px] text-slate-400 font-mono">{new Date(blog.time).toLocaleDateString('ja-JP')}</span>
                          </div>
                        </div>
                        <div className={`flex items-center justify-start gap-5 ${styles.textMuted} pt-3 border-t ${styles.borderMain} mt-3 text-xs font-semibold`}>
                          <button onClick={(e) => { e.stopPropagation(); handleLikeBlog(blog.id, blog.likes); }} className={`flex items-center gap-1.5 transition-colors hover:text-pink-400 bg-transparent py-1 ${blog.likes && loginUser && blog.likes[loginUser.id] ? 'text-pink-500' : ''}`}>
                            <Icon name="Heart" size={14} className={blog.likes && loginUser && blog.likes[loginUser.id] ? "fill-current" : ""} /> {(Object.keys(blog.likes || {}).length || 0) > 0 && <span>{Object.keys(blog.likes).length}</span>}
                          </button>
                          <button className="flex items-center gap-1.5 transition-colors bg-transparent py-1 pointer-events-none">
                            <Icon name="MessageSquare" size={14} /> {(blog.comments?.length || 0) > 0 && <span>{blog.comments.length}</span>}
                          </button>
                          <button onClick={(e) => { e.stopPropagation(); onShareBlogToTweet(blog); }} className="flex items-center gap-1.5 transition-colors hover:text-emerald-500 bg-transparent py-1">
                            <Icon name="Repeat" size={14} />
                          </button>
                        </div>
                      </div>
                    ))
                  );
                })()}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  </div>
);

export interface NewsViewProps {
  styles: any;
  isAdmin: boolean;
  newsList: any[];
  deletedDocIds: string[];
  onOpenAdminSettings: () => void;
  onConfirmDeleteNews: (news: any) => void;
  renderTextWithLinksAndTags: (text: string) => React.ReactNode;
}

export const NewsView: React.FC<NewsViewProps> = ({
  styles,
  isAdmin,
  newsList,
  deletedDocIds,
  onOpenAdminSettings,
  onConfirmDeleteNews,
  renderTextWithLinksAndTags,
}) => (
  <div className="flex-1 flex flex-col overflow-hidden animate-fadeIn p-4 md:p-6 pb-0 md:pb-0 w-full relative min-h-0">
    <div className="max-w-3xl mx-auto w-full flex-1 flex flex-col overflow-hidden">
      <div className="flex items-center justify-between mb-4 shrink-0">
        <h3 className="text-base font-black flex items-center gap-2 text-purple-600 dark:text-purple-400">
          <Icon name="Megaphone" size={20} /> 公式ニュース
        </h3>
        {isAdmin && (
          <button onClick={onOpenAdminSettings} className="text-xs bg-purple-600 hover:bg-purple-750 text-white font-extrabold px-3 py-1.5 rounded-xl shadow flex items-center gap-1 select-none">
            <Icon name="Plus" size={12} /> ニュース管理・投稿
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto space-y-4 pr-1">
        {newsList.filter((n: any) => !deletedDocIds.includes(n.id)).length === 0 ? (
          <div className="text-center py-20 text-slate-400 text-xs">公式ニュースはありません。</div>
        ) : (
          newsList.filter((n: any) => !deletedDocIds.includes(n.id)).map((news: any) => (
            <div key={news.id} className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-5 shadow-sm transition hover:shadow-md animate-fadeIn relative`}>
              {isAdmin && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onConfirmDeleteNews(news);
                  }}
                  className="absolute top-4 right-4 text-slate-400 hover:text-red-500 bg-transparent p-1"
                >
                  <Icon name="Trash2" size={14} />
                </button>
              )}
              <div className="flex items-center gap-2 mb-2 select-none">
                <span className="text-[9px] font-black text-amber-500 bg-amber-500/10 px-2 py-0.5 rounded-full uppercase tracking-wider">運営アナウンス</span>
                <span className={`text-[10px] ${styles.textMuted}`}>{new Date(news.time).toLocaleString('ja-JP')}</span>
              </div>
              <h4 className="font-extrabold text-sm md:text-base mb-2 select-text">{news.title}</h4>
              <p className="text-xs md:text-sm whitespace-pre-wrap leading-relaxed select-text text-slate-700 dark:text-slate-300">
                {renderTextWithLinksAndTags(news.content)}
              </p>
            </div>
          ))
        )}
      </div>
    </div>
  </div>
);
