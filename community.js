(() => {
    const config = window.SUPABASE_CONFIG || {};
    let client = window.NATO_SUPABASE_CLIENT || null;
    let session = null;
    let ownProfile = null;
    let modalBody = null;
    let avatarPreviewUrl = null;
    let activeCommentArticleKey = null;
    let commentReplyTarget = null;
    let commentAttachmentFile = null;
    let commentAttachmentPreviewUrl = null;
    let activeSocialTab = 'profile';
    let activeGroupId = null;
    let pendingSocialTab = null;
    const avatarBucket = 'profile-avatars';
    const avatarTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);
    const maxAvatarSize = 5 * 1024 * 1024;

    const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
    const safeImage = (value) => {
        const url = String(value || '').trim();
        if (!url) return '';
        if (url.startsWith('./images/') && !url.includes('..')) {
            try {
                const parsed = new URL(url, location.href);
                return ['https:', 'http:', 'file:'].includes(parsed.protocol) ? parsed.href : '';
            } catch { return ''; }
        }
        if (/^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/]+=*$/i.test(url)) return url;
        try {
            const parsed = new URL(url, location.href);
            return parsed.protocol === 'https:' ? parsed.href : '';
        } catch { return ''; }
    };
    const profileBackground = (value) => ['blue', 'mint', 'violet', 'rose', 'amber', 'slate'].includes(value) ? value : 'blue';
    const statusMarkup = (text, type = '') => `<div class="community-status ${type}" role="status">${escape(text)}</div>`;
    const profileImage = (profile, sizeClass = '') => {
        const src = safeImage(profile?.avatar_url);
        return src
            ? `<img class="community-avatar ${sizeClass}" src="${escape(src)}" alt="${escape(profile?.display_name || 'Profile')}" loading="lazy">`
            : `<div class="community-avatar community-avatar-placeholder ${sizeClass}" aria-hidden="true"><i class="fa-solid fa-user"></i></div>`;
    };

    function getClient() {
        if (client) return client;
        const key = config.anonKey;
        let safeKey = typeof key === 'string' && key.startsWith('sb_publishable_');
        if (!safeKey && typeof key === 'string') {
            try {
                const encoded = key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
                safeKey = JSON.parse(atob(encoded.padEnd(encoded.length + (4 - encoded.length % 4) % 4, '='))).role === 'anon';
            } catch { safeKey = false; }
        }
        if (!window.supabase || !config.url || !safeKey) return null;
        client = window.NATO_SUPABASE_CLIENT || window.supabase.createClient(config.url, key);
        window.NATO_SUPABASE_CLIENT = client;
        return client;
    }

    function ensureModal() {
        if (document.getElementById('community-modal')) return;
        document.body.insertAdjacentHTML('beforeend', `
            <div id="community-modal" class="community-modal" aria-hidden="true">
                <div id="profile-settings-drawer" class="profile-settings-drawer" aria-hidden="true">
                    <button class="profile-settings-backdrop" type="button" data-profile-settings-close aria-label="បិទការកំណត់"></button>
                    <aside class="profile-settings-panel" role="dialog" aria-modal="true" aria-labelledby="profile-settings-title">
                        <header class="community-dialog-header">
                            <h2 id="profile-settings-title">ការកំណត់ប្រវត្តិរូប</h2>
                            <button class="community-close" type="button" data-profile-settings-close aria-label="បិទ"><i class="fa-solid fa-xmark"></i></button>
                        </header>
                        <div id="profile-settings-body" class="community-dialog-body"></div>
                    </aside>
                </div>
                <section class="community-dialog" role="dialog" aria-modal="true" aria-labelledby="community-modal-title">
                    <header class="community-dialog-header">
                        <h2 id="community-modal-title">គណនី</h2>
                        <button class="community-close" type="button" data-community-close aria-label="បិទ"><i class="fa-solid fa-xmark"></i></button>
                    </header>
                    <div id="community-modal-body" class="community-dialog-body"></div>
                </section>
            </div>
        `);
        const modal = document.getElementById('community-modal');
        modalBody = document.getElementById('community-modal-body');
        modal.addEventListener('click', (event) => {
            if (event.target === modal || event.target.closest('[data-community-close]')) closeModal();
            if (event.target.closest('[data-profile-settings-close]')) closeProfileSettings();
        });
        document.addEventListener('keydown', (event) => {
            if (event.key !== 'Escape') return;
            if (document.getElementById('article-comments-drawer')?.classList.contains('is-open')) closeArticleCommentsDrawer();
            else if (document.getElementById('profile-settings-drawer')?.classList.contains('is-open')) closeProfileSettings();
            else if (modal.classList.contains('is-open')) closeModal();
        });
    }

    function ensureCommentsDrawer() {
        if (document.getElementById('article-comments-drawer')) return;
        document.body.insertAdjacentHTML('beforeend', `
            <div id="article-comments-drawer" class="comments-drawer" aria-hidden="true">
                <button class="comments-drawer-backdrop" type="button" data-comments-close aria-label="បិទមតិយោបល់"></button>
                <section class="comments-drawer-panel" role="dialog" aria-modal="true" aria-labelledby="article-comments-title">
                    <header class="comments-drawer-header">
                        <h2 id="article-comments-title">មតិយោបល់</h2>
                        <button class="community-close" type="button" data-comments-close aria-label="បិទ"><i class="fa-solid fa-xmark"></i></button>
                    </header>
                    <div id="article-comments-drawer-body" class="comments-drawer-body"></div>
                </section>
            </div>
        `);
        const drawer = document.getElementById('article-comments-drawer');
        drawer.addEventListener('click', (event) => {
            if (event.target === drawer || event.target.closest('[data-comments-close]')) closeArticleCommentsDrawer();
        });
    }

    function openArticleCommentsDrawer(articleKey) {
        ensureCommentsDrawer();
        activeCommentArticleKey = String(articleKey);
        const drawer = document.getElementById('article-comments-drawer');
        drawer.classList.add('is-open');
        drawer.setAttribute('aria-hidden', 'false');
        document.body.classList.add('overflow-hidden');
        openArticleComments(activeCommentArticleKey);
    }

    function closeArticleCommentsDrawer() {
        const drawer = document.getElementById('article-comments-drawer');
        if (!drawer) return;
        drawer.classList.remove('is-open');
        drawer.setAttribute('aria-hidden', 'true');
        activeCommentArticleKey = null;
        if (!document.getElementById('civ-detail-modal')?.classList.contains('flex')
            && !document.getElementById('community-modal')?.classList.contains('is-open')) {
            document.body.classList.remove('overflow-hidden');
        }
    }

    function ensureAccountButton() {
        if (document.getElementById('community-account-button')) return;
        const header = document.querySelector('header .max-w-5xl');
        const actions = header?.children[1];
        if (!actions) return;
        const button = document.createElement('button');
        button.id = 'community-account-button';
        button.type = 'button';
        button.className = 'site-nav-button';
        button.innerHTML = '<i class="site-nav-icon fa-regular fa-user" aria-hidden="true"></i><span class="community-account-label">ចូលគណនី</span>';
        button.addEventListener('click', () => openProfile(session?.user?.id || null));
        const soundButton = document.getElementById('sound-toggle-btn');
        actions.insertBefore(button, soundButton || null);
    }

    function ensureMobileSocialNav() {
        if (document.getElementById('mobile-social-nav')) return;
        document.body.insertAdjacentHTML('beforeend', `
            <nav id="mobile-social-nav" class="mobile-social-nav" aria-label="ម៉ឺនុយសហគមន៍">
                <button type="button" data-mobile-view="quiz"><i class="fa-solid fa-gamepad"></i><span>សំណួរ</span></button>
                <button type="button" data-mobile-view="math"><i class="fa-solid fa-square-root-variable"></i><span>គណិត</span></button>
                <button type="button" data-mobile-social-tab="profile"><i class="fa-regular fa-user"></i><span>Profile</span></button>
                <button type="button" data-mobile-social-tab="notifications"><i class="fa-regular fa-bell"></i><span>ជូនដំណឹង</span><span id="mobile-notification-count" class="community-nav-badge community-hidden"></span></button>
                <button type="button" data-mobile-social-tab="friends"><i class="fa-solid fa-user-group"></i><span>Friends</span></button>
            </nav>
        `);
        document.querySelectorAll('[data-mobile-social-tab]').forEach((button) => {
            button.addEventListener('click', () => openSocialTab(button.dataset.mobileSocialTab));
        });
        document.querySelectorAll('[data-mobile-view]').forEach((button) => {
            button.addEventListener('click', () => window.switchView?.(button.dataset.mobileView));
        });
        document.body.classList.add('has-mobile-social-nav');
    }

    async function openSocialTab(tab) {
        if (!session) {
            pendingSocialTab = tab;
            renderSignedOut();
            return;
        }
        await renderOwnProfile();
        switchSocialTab(tab);
    }

    function showModal(title, variant = '') {
        ensureModal();
        document.getElementById('community-modal-title').textContent = title;
        const modal = document.getElementById('community-modal');
        modal.querySelector('.community-dialog').classList.toggle('community-profile-dialog', variant === 'profile');
        closeProfileSettings();
        modal.classList.add('is-open');
        modal.setAttribute('aria-hidden', 'false');
        document.body.classList.add('overflow-hidden');
    }

    function closeModal() {
        const modal = document.getElementById('community-modal');
        if (!modal) return;
        closeProfileSettings();
        modal.classList.remove('is-open');
        modal.setAttribute('aria-hidden', 'true');
        document.querySelectorAll('[data-mobile-social-tab]').forEach((button) => button.classList.remove('is-active'));
        if (!document.getElementById('civ-detail-modal')?.classList.contains('flex')) {
            document.body.classList.remove('overflow-hidden');
        }
    }

    function openProfileSettings() {
        const drawer = document.getElementById('profile-settings-drawer');
        if (!drawer) return;
        drawer.classList.add('is-open');
        drawer.setAttribute('aria-hidden', 'false');
    }

    function closeProfileSettings() {
        const drawer = document.getElementById('profile-settings-drawer');
        if (!drawer) return;
        drawer.classList.remove('is-open');
        drawer.setAttribute('aria-hidden', 'true');
    }

    function setFeedback(text, type = '') {
        const box = document.getElementById('community-feedback');
        if (box) box.innerHTML = statusMarkup(text, type);
    }

    function bindProfileLinks(root = modalBody) {
        root?.querySelectorAll('[data-profile-id]').forEach((button) => {
            button.addEventListener('click', () => {
                if (button.closest('#article-comments-drawer')) closeArticleCommentsDrawer();
                openProfile(button.dataset.profileId);
            });
        });
    }

    function profileNeedsOnboarding(profile) {
        if (!profile) return true;
        return /^member_|^user_/i.test(profile.username || '') || !profile.display_name || profile.display_name === 'សមាជិក' || !safeImage(profile.avatar_url);
    }

    async function requireProfileOnboarding() {
        if (!session) return;
        ownProfile = ownProfile || await fetchProfile(session.user.id).catch(() => null);
        if (profileNeedsOnboarding(ownProfile)) {
            await renderOwnProfile();
            openProfileSettings();
            setFeedback('សូមដាក់ឈ្មោះ រូប Profile និង Username ជាមុនសិន។', 'error');
        }
    }

    async function signInWithGoogle() {
        const db = getClient();
        if (!db) return setFeedback('មិនទាន់កំណត់ Supabase config ត្រឹមត្រូវ។');
        const { error } = await db.auth.signInWithOAuth({
            provider: 'google',
            options: { redirectTo: `${location.origin}${location.pathname}${location.search}` }
        });
        if (error) setFeedback(error.message, 'error');
    }

    function renderSignedOut() {
        showModal('ចូលប្រើ Nato Novex');
        modalBody.innerHTML = `
            <div class="community-stack">
                <p class="muted">ចូលដោយ Google ដើម្បីកែប្រវត្តិរូប បន្ថែមមិត្តភក្តិ និងសរសេរមតិលើអត្ថបទអរិយធម៌។</p>
                <button id="community-google-login" class="community-button" type="button"><i class="fa-brands fa-google"></i> បន្តដោយ Google</button>
                <p class="muted" style="font-size:12px;margin:0">បើ Google login មិនទាន់ដំណើរការ សូមកំណត់ Google provider និង Redirect URL ក្នុង Supabase Auth ជាមុន។</p>
                <div id="community-feedback"></div>
            </div>
        `;
        document.getElementById('community-google-login').addEventListener('click', signInWithGoogle);
    }

    async function fetchProfile(userId) {
        const db = getClient();
        if (!db || !userId) return null;
        const { data, error } = await db.from('profiles')
            .select('user_id,username,display_name,avatar_url,bio,profile_background,created_at')
            .eq('user_id', userId).maybeSingle();
        if (error) throw error;
        return data;
    }

    async function openProfile(userId) {
        if (!userId) return session ? renderOwnProfile() : renderSignedOut();
        if (session && userId === session.user.id) return renderOwnProfile();
        showModal('ប្រវត្តិរូប', 'profile');
        modalBody.innerHTML = '<p class="muted">កំពុងបើកប្រវត្តិរូប…</p>';
        try {
            const profile = await fetchProfile(userId);
            if (!profile) throw new Error('រកមិនឃើញប្រវត្តិរូបនេះទេ។');
            let relationship = null;
            if (session) {
                const db = getClient();
                const [sent, received] = await Promise.all([
                    db.from('friend_requests').select('id,status').eq('requester_id', session.user.id).eq('target_id', userId).maybeSingle(),
                    db.from('friend_requests').select('id,status').eq('requester_id', userId).eq('target_id', session.user.id).maybeSingle()
                ]);
                relationship = sent.data?.status ? { ...sent.data, direction: 'sent' } : received.data?.status ? { ...received.data, direction: 'received' } : null;
            }
            const bg = profileBackground(profile.profile_background);
            modalBody.innerHTML = `
                <div class="community-profile-banner community-bg-${bg}">
                    <div class="community-row">${profileImage(profile)}<div><div class="community-person-name">${escape(profile.display_name)}</div><div class="community-username">@${escape(profile.username)}</div></div></div>
                    <p class="community-bio">${escape(profile.bio || 'មិនទាន់មានព័ត៌មានណែនាំ។')}</p>
                </div>
                <div class="community-dialog-body">
                    ${!session ? '<button id="profile-sign-in" class="community-button secondary" type="button"><i class="fa-brands fa-google"></i> ចូល Google ដើម្បីបន្ថែមមិត្ត</button>' : relationship?.status === 'accepted' ? '<span class="community-status success">បានភ្ជាប់ជាមិត្តហើយ</span>' : relationship?.status === 'pending' && relationship.direction === 'sent' ? '<span class="community-status">បានផ្ញើសំណើមិត្តភាពរួចហើយ</span>' : relationship?.status === 'pending' ? '<button id="accept-profile-friend" class="community-button" type="button">ទទួលសំណើមិត្តភាព</button>' : '<button id="add-profile-friend" class="community-button" type="button"><i class="fa-solid fa-user-plus"></i> បន្ថែមមិត្ត</button>'}
                    <div id="community-feedback"></div>
                </div>
            `;
            document.getElementById('add-profile-friend')?.addEventListener('click', () => sendFriendRequest(userId));
            document.getElementById('accept-profile-friend')?.addEventListener('click', () => answerFriendRequest(relationship.id, true, userId));
            document.getElementById('profile-sign-in')?.addEventListener('click', signInWithGoogle);
        } catch (error) {
            modalBody.innerHTML = statusMarkup(error.message, 'error');
        }
    }

    async function renderOwnProfile() {
        showModal('ប្រវត្តិរូប', 'profile');
        modalBody.innerHTML = '<p class="muted">កំពុងបើកគណនី…</p>';
        try {
            ownProfile = await fetchProfile(session.user.id);
            if (!ownProfile) {
                const meta = session.user.user_metadata || {};
                const username = `user_${session.user.id.replace(/-/g, '').slice(0, 10)}`;
                const { error } = await getClient().from('profiles').upsert({
                    user_id: session.user.id,
                    username,
                    display_name: String(meta.full_name || meta.name || 'សមាជិក').slice(0, 60)
                }, { onConflict: 'user_id' });
                if (error) throw error;
                ownProfile = await fetchProfile(session.user.id);
            }
            renderOwnProfileForm();
            await renderSocialLists();
        } catch (error) {
            modalBody.innerHTML = `${statusMarkup(error.message, 'error')}<button id="community-profile-retry" class="community-button secondary" type="button">ព្យាយាមម្ដងទៀត</button>`;
            document.getElementById('community-profile-retry').addEventListener('click', renderOwnProfile);
        }
    }

    function renderOwnProfileForm() {
        const p = ownProfile;
        if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
        avatarPreviewUrl = null;
        modalBody.innerHTML = `
            <div class="community-profile-page">
                <div class="community-profile-banner community-bg-${profileBackground(p.profile_background)}">
                    <div class="community-profile-heading">
                        ${profileImage(p)}
                        <div class="community-profile-identity"><div class="community-person-name">${escape(p.display_name)}</div><div class="community-username">@${escape(p.username)}</div></div>
                        <button id="profile-settings-toggle" class="community-profile-menu" type="button" aria-label="ការកំណត់ប្រវត្តិរូប" title="ការកំណត់ប្រវត្តិរូប"><i class="fa-solid fa-ellipsis-vertical"></i></button>
                    </div>
                    <p class="community-bio">${escape(p.bio || 'មិនទាន់មានព័ត៌មានណែនាំ។')}</p>
                </div>
                <div class="community-dialog-body community-profile-content">
                    <section class="community-social-view" data-social-view="profile">
                        <div class="community-profile-summary">
                            <h3>សួស្តី ${escape(p.display_name)}</h3>
                            <p>${escape(p.bio || 'បន្ថែមព័ត៌មានអំពីខ្លួនអ្នកក្នុងការកំណត់ Profile។')}</p>
                        </div>
                        <button id="community-logout" class="community-button danger" type="button"><i class="fa-solid fa-arrow-right-from-bracket"></i> ចាកចេញ</button>
                    </section>
                    <section class="community-social-view community-hidden" data-social-view="notifications">
                        <div class="community-section-heading"><h3>ការជូនដំណឹង</h3><button id="refresh-notifications" class="community-icon-button" type="button" title="ផ្ទុកឡើងវិញ"><i class="fa-solid fa-rotate"></i></button></div>
                        <div id="community-notifications" class="community-list"></div>
                        <div data-social-feedback></div>
                    </section>
                    <section class="community-social-view community-hidden" data-social-view="friends">
                        <section class="community-profile-section">
                            <h3 class="community-section-title">ស្វែងរកមិត្តដោយ Username</h3>
                            <form id="community-find-friend" class="community-row"><input id="friend-username" aria-label="Username មិត្ត" placeholder="ឧ. sokha_01"><button class="community-button" type="submit"><i class="fa-solid fa-magnifying-glass"></i> ស្វែងរក</button></form>
                            <div id="friend-search-result"></div>
                        </section>
                        <div id="community-social-lists"></div>
                        <section class="community-profile-section">
                            <div class="community-section-heading"><h3>គ្រុបរបស់ខ្ញុំ</h3><div class="community-section-actions"><button id="refresh-groups" class="community-icon-button" type="button" title="ផ្ទុកឡើងវិញ"><i class="fa-solid fa-rotate"></i></button><button id="toggle-create-group" class="community-button community-button-compact" type="button"><i class="fa-solid fa-plus"></i> បង្កើតគ្រុប</button></div></div>
                            <form id="community-create-group-form" class="community-create-group-form community-hidden">
                                <div class="community-field"><label for="community-group-name">ឈ្មោះគ្រុប</label><input id="community-group-name" maxlength="60" minlength="2" required placeholder="ឧ. មិត្តរៀនគណិតវិទ្យា"></div>
                                <div class="community-field"><label for="community-group-description">ការពិពណ៌នា <span>(មិនចាំបាច់)</span></label><textarea id="community-group-description" maxlength="240" placeholder="គ្រុបនេះសម្រាប់..."></textarea></div>
                                <div class="community-create-group-actions"><button id="cancel-create-group" class="community-button secondary" type="button">បោះបង់</button><button class="community-button" type="submit"><i class="fa-solid fa-plus"></i> បង្កើតគ្រុប</button></div>
                            </form>
                            <div id="community-groups" class="community-list"></div>
                        </section>
                        <section id="community-group-detail" class="community-group-detail community-hidden"></section>
                        <div data-social-feedback></div>
                    </section>
                </div>
                <nav class="community-bottom-nav" aria-label="ម៉ឺនុយសហគមន៍">
                    <button type="button" data-social-tab="profile" class="is-active"><i class="fa-regular fa-user"></i><span>Profile</span></button>
                    <button type="button" data-social-tab="notifications"><i class="fa-regular fa-bell"></i><span>ជូនដំណឹង</span><span id="community-notification-count" class="community-nav-badge community-hidden"></span></button>
                    <button type="button" data-social-tab="friends"><i class="fa-solid fa-user-group"></i><span>Friends</span></button>
                </nav>
            </div>
        `;
        const settingsBody = document.getElementById('profile-settings-body');
        settingsBody.innerHTML = `
            <form id="community-profile-form" class="community-stack">
                <section class="community-settings-section">
                    <h3 class="community-settings-section-title">រូបភាព Profile</h3>
                    <div class="community-avatar-upload">
                        <img id="profile-avatar-preview" src="${escape(safeImage(p.avatar_url))}" alt="រូប Profile" onerror="this.hidden=true" ${safeImage(p.avatar_url) ? '' : 'hidden'}>
                        <div class="community-field"><label for="profile-avatar-file">អាប់ឡូតរូបភាព</label><input id="profile-avatar-file" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif"><small>JPG, PNG, WebP, GIF ឬ AVIF, មិនលើស 5 MB</small></div>
                    </div>
                    <div class="community-field"><label for="profile-avatar">ឬដាក់លីងរូប Profile</label><input id="profile-avatar" type="url" placeholder="https://..." value="${escape(p.avatar_url || '')}"></div>
                </section>
                <section class="community-settings-section">
                    <h3 class="community-settings-section-title">ព័ត៌មានផ្ទាល់ខ្លួន</h3>
                    <div class="community-field"><label for="profile-name">ឈ្មោះបង្ហាញ</label><input id="profile-name" maxlength="60" required value="${escape(p.display_name)}"></div>
                    <div class="community-field"><label for="profile-username">Username</label><input id="profile-username" minlength="3" maxlength="24" pattern="[A-Za-z0-9_]{3,24}" required value="${escape(p.username)}"><small>ប្រើតែអក្សរ អក្សរលេខ និង _</small></div>
                    <div class="community-field"><label for="profile-bio">អំពីខ្ញុំ</label><textarea id="profile-bio" maxlength="180" placeholder="សរសេរណែនាំខ្លួនខ្លីៗ">${escape(p.bio || '')}</textarea></div>
                    <div class="community-field"><label for="profile-background">ពណ៌ផ្ទៃ Profile</label><select id="profile-background"><option value="blue">ខៀវ</option><option value="mint">បៃតងស្រាល</option><option value="violet">ស្វាយស្រាល</option><option value="rose">ផ្កាឈូក</option><option value="amber">មាសស្រាល</option><option value="slate">ប្រផេះ</option></select></div>
                </section>
                <section class="community-settings-section">
                    <h3 class="community-settings-section-title">សុវត្ថិភាព</h3>
                    <div class="community-field"><label for="profile-password">ពាក្យសម្ងាត់ថ្មី</label><input id="profile-password" type="password" autocomplete="new-password" minlength="8" placeholder="ទុកទទេបើមិនប្តូរ"></div>
                </section>
                <div id="community-feedback"></div>
                <button class="community-button" type="submit"><i class="fa-solid fa-floppy-disk"></i> រក្សាទុកការកំណត់</button>
            </form>
        `;
        document.getElementById('profile-background').value = profileBackground(p.profile_background);
        document.getElementById('profile-settings-toggle').addEventListener('click', openProfileSettings);
        document.getElementById('profile-avatar-file').addEventListener('change', previewAvatarFile);
        document.getElementById('profile-avatar').addEventListener('input', (event) => {
            const fileInput = document.getElementById('profile-avatar-file');
            if (fileInput.files?.length) fileInput.value = '';
            const preview = document.getElementById('profile-avatar-preview');
            const imageUrl = safeImage(event.target.value);
            preview.hidden = !imageUrl;
            if (imageUrl) preview.src = imageUrl;
        });
        document.getElementById('community-profile-form').addEventListener('submit', saveOwnProfile);
        document.getElementById('community-find-friend').addEventListener('submit', findFriend);
        document.querySelectorAll('[data-social_tab]').forEach((button) => {
            button.addEventListener('click', () => switchSocialTab(button.dataset.socialTab));
        });
        document.getElementById('refresh-notifications').addEventListener('click', loadNotifications);
        document.getElementById('refresh-groups').addEventListener('click', loadGroups);
        document.getElementById('community-create-group-form').addEventListener('submit', createGroup);
        document.getElementById('toggle-create-group').addEventListener('click', toggleGroupForm);
        document.getElementById('cancel-create-group').addEventListener('click', closeGroupForm);
        document.getElementById('community-logout').addEventListener('click', async () => { await getClient().auth.signOut(); closeModal(); });
        activeSocialTab = 'profile';
        updateSocialTabUI();
        loadNotifications();
        loadGroups();
    }

    function previewAvatarFile(event) {
        const file = event.target.files?.[0];
        if (!file) return;
        if (!avatarTypes.has(file.type)) {
            event.target.value = '';
            return setFeedback('ប្រភេទរូបភាពនេះមិនទាន់គាំទ្រទេ។', 'error');
        }
        if (file.size > maxAvatarSize) {
            event.target.value = '';
            return setFeedback('រូប Profile ត្រូវមានទំហំមិនលើស 5 MB។', 'error');
        }
        const preview = document.getElementById('profile-avatar-preview');
        if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
        avatarPreviewUrl = URL.createObjectURL(file);
        preview.src = avatarPreviewUrl;
        preview.hidden = false;
        setFeedback('បានជ្រើសរើសរូប Profile។ ចុចរក្សាទុកដើម្បីអាប់ឡូត។', 'success');
    }

    async function saveOwnProfile(event) {
        event.preventDefault();
        const username = document.getElementById('profile-username').value.trim();
        const avatarFile = document.getElementById('profile-avatar-file').files?.[0];
        let avatarUrl = document.getElementById('profile-avatar').value.trim();
        if (avatarFile && (!avatarTypes.has(avatarFile.type) || avatarFile.size > maxAvatarSize)) {
            return setFeedback('សូមជ្រើសរើសរូបដែលគាំទ្រ និងមានទំហំមិនលើស 5 MB។', 'error');
        }
        if (avatarUrl && !safeImage(avatarUrl) && !avatarFile) return setFeedback('រូប Profile ត្រូវប្រើលីង HTTPS ត្រឹមត្រូវ។', 'error');
        let uploadedAvatarPath = null;
        const db = getClient();
        const saveButton = document.querySelector('#community-profile-form button[type="submit"]');
        if (saveButton) saveButton.disabled = true;
        if (avatarFile) {
            const extension = ({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','image/avif':'avif'})[avatarFile.type];
            const fileId = window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
            uploadedAvatarPath = `${session.user.id}/${fileId}.${extension}`;
            setFeedback('កំពុងអាប់ឡូតរូប Profile…');
            let uploadError;
            try {
                ({ error: uploadError } = await db.storage.from(avatarBucket).upload(uploadedAvatarPath, avatarFile, {
                    contentType: avatarFile.type,
                    upsert: false
                }));
            } catch (error) {
                if (saveButton) saveButton.disabled = false;
                return setFeedback(`ភ្ជាប់ទៅកន្លែងរក្សារូបមិនបាន៖ ${error.message || 'សូមពិនិត្យ internet ហើយសាកម្ដងទៀត។'}`, 'error');
            }
            if (uploadError) {
                if (saveButton) saveButton.disabled = false;
                const message = `${uploadError.message || ''} ${uploadError.statusCode || ''}`.toLowerCase();
                if (message.includes('bucket') || message.includes('not found')) {
                    return setFeedback('មិនទាន់បង្កើត profile-avatars bucket ទេ។ សូម run supabase/storage_setup.sql ក្នុង Supabase SQL Editor។', 'error');
                }
                if (message.includes('row-level') || message.includes('permission') || message.includes('unauthorized') || message.includes('policy')) {
                    return setFeedback('Storage policy មិនអនុញ្ញាតឲ្យអ្នកអាប់ឡូតរូប Profile។ សូម run supabase/storage_setup.sql ចុងក្រោយបន្តិចម្តងទៀត។', 'error');
                }
                return setFeedback(`អាប់ឡូតរូបមិនបាន៖ ${uploadError.message || 'Unknown storage error'} (បើមាន bucket រួចហើយ សូមពិនិត្យ Storage policy និង folder ដោយ ID របស់អ្នក)`, 'error');
            }
            avatarUrl = db.storage.from(avatarBucket).getPublicUrl(uploadedAvatarPath).data.publicUrl;
        }
        const profile = {
            user_id: session.user.id,
            username,
            display_name: document.getElementById('profile-name').value.trim(),
            avatar_url: avatarUrl || null,
            bio: document.getElementById('profile-bio').value.trim(),
            profile_background: profileBackground(document.getElementById('profile-background').value)
        };
        const { error } = await db.from('profiles').upsert(profile, { onConflict: 'user_id' });
        if (saveButton) saveButton.disabled = false;
        if (error) {
            if (uploadedAvatarPath) await db.storage.from(avatarBucket).remove([uploadedAvatarPath]);
            return setFeedback(error.message.includes('username') ? 'Username នេះប្រហែលមានអ្នកប្រើហើយ ឬទម្រង់មិនត្រឹមត្រូវ។' : error.message, 'error');
        }
        const newPassword = document.getElementById('profile-password').value;
        if (newPassword) {
            const { error: passwordError } = await getClient().auth.updateUser({ password: newPassword });
            if (passwordError) return setFeedback(`Profile បានរក្សាទុក ប៉ុន្តែប្តូរពាក្យសម្ងាត់មិនបាន៖ ${passwordError.message}`, 'error');
        }
        ownProfile = profile;
        renderAccountButton();
        renderOwnProfileForm();
        await renderSocialLists();
        openProfileSettings();
        setFeedback('បានរក្សាទុកប្រវត្តិរូបរួចរាល់។', 'success');
    }

    async function findFriend(event) {
        event.preventDefault();
        const username = document.getElementById('friend-username').value.trim().replace(/^@/, '');
        const result = document.getElementById('friend-search-result');
        const { data, error } = await getClient().from('profiles')
            .select('user_id,username,display_name,avatar_url,bio,profile_background')
            .ilike('username', username).maybeSingle();
        if (error) return result.innerHTML = statusMarkup(error.message, 'error');
        if (!data) return result.innerHTML = statusMarkup('រកមិនឃើញ Username នេះទេ។');
        result.innerHTML = profileCard(data, data.user_id === session.user.id ? 'នេះជា Profile របស់អ្នក។' : '');
        bindProfileLinks(result);
        result.querySelector('[data-open-profile]')?.addEventListener('click', () => openProfile(data.user_id));
    }

    function profileCard(profile, note = '') {
        return `<div class="community-list-item">${profileImage(profile)}<div class="community-list-item-main"><button type="button" data-open-profile="${escape(profile.user_id)}">${escape(profile.display_name)}</button><div class="community-username">@${escape(profile.username)} ${escape(note)}</div></div></div>`;
    }

    async function renderSocialLists() {
        const db = getClient();
        const userId = session.user.id;
        const [incoming, relations] = await Promise.all([
            db.from('friend_requests').select('id,requester_id,created_at').eq('target_id', userId).eq('status', 'pending').order('created_at', { ascending: false }),
            db.from('friend_requests').select('id,requester_id,target_id,status').or(`requester_id.eq.${userId},target_id.eq.${userId}`).eq('status', 'accepted')
        ]);
        const host = document.getElementById('community-social-lists');
        if (incoming.error || relations.error) return host.innerHTML = statusMarkup((incoming.error || relations.error).message, 'error');
        const incomingIds = (incoming.data || []).map(row => row.requester_id);
        const friendIds = [...new Set((relations.data || []).map(row => row.requester_id === userId ? row.target_id : row.requester_id))];
        const allIds = [...new Set([...incomingIds, ...friendIds])];
        let profiles = [];
        if (allIds.length) {
            const { data, error } = await db.from('profiles').select('user_id,username,display_name,avatar_url,profile_background').in('user_id', allIds);
            if (error) return host.innerHTML = statusMarkup(error.message, 'error');
            profiles = data || [];
        }
        const byId = new Map(profiles.map(profile => [profile.user_id, profile]));
        const requestsHtml = (incoming.data || []).map(row => {
            const p = byId.get(row.requester_id);
            return `<div class="community-list-item">${profileImage(p)}<div class="community-list-item-main"><button type="button" data-profile-id="${escape(row.requester_id)}">${escape(p?.display_name || 'សមាជិក')}</button><div class="community-username">@${escape(p?.username || '')}</div></div><div class="community-row"><button class="community-button" type="button" data-accept-request="${escape(row.id)}">ទទួល</button><button class="community-button danger" type="button" data-reject-request="${escape(row.id)}">បដិសេធ</button></div></div>`;
        }).join('') || '<p class="community-username">គ្មានសំណើមិត្តថ្មីទេ។</p>';
        const friendsHtml = friendIds.map(id => byId.get(id)).filter(Boolean).map(p => profileCard(p)).join('') || '<p class="community-username">មិនទាន់មានមិត្តភក្តិទេ។</p>';
        host.innerHTML = `<h3 class="community-section-title">សំណើមិត្តភាព</h3><div class="community-list">${requestsHtml}</div><h3 class="community-section-title">មិត្តភក្តិ</h3><div class="community-list">${friendsHtml}</div>`;
        host.querySelectorAll('[data-accept-request]').forEach(button => button.addEventListener('click', () => answerFriendRequest(button.dataset.acceptRequest, true)));
        host.querySelectorAll('[data-reject-request]').forEach(button => button.addEventListener('click', () => answerFriendRequest(button.dataset.rejectRequest, false)));
        bindProfileLinks(host);
        host.querySelectorAll('[data-open-profile]').forEach(button => button.addEventListener('click', () => openProfile(button.dataset.openProfile)));
    }

    function switchSocialTab(tab) {
        activeSocialTab = ['profile', 'notifications', 'friends'].includes(tab) ? tab : 'profile';
        updateSocialTabUI();
        if (activeSocialTab === 'notifications') loadNotifications();
        if (activeSocialTab === 'friends') {
            renderSocialLists();
            loadGroups();
        }
    }

    function updateSocialTabUI() {
        document.querySelectorAll('[data-social-view]').forEach((view) => {
            view.classList.toggle('community-hidden', view.dataset.socialView !== activeSocialTab);
        });
        document.querySelectorAll('[data-social-tab]').forEach((button) => {
            button.classList.toggle('is-active', button.dataset.socialTab === activeSocialTab);
        });
        document.querySelectorAll('[data-mobile-social-tab]').forEach((button) => {
            button.classList.toggle('is-active', button.dataset.mobileSocialTab === activeSocialTab);
        });
        document.querySelectorAll('[data-mobile-view]').forEach((button) => button.classList.remove('is-active'));
    }

    function toggleGroupForm() {
        const form = document.getElementById('community-create-group-form');
        if (!form) return;
        const opening = form.classList.contains('community-hidden');
        form.classList.toggle('community-hidden', !opening);
        document.getElementById('toggle-create-group').setAttribute('aria-expanded', String(opening));
        if (opening) document.getElementById('community-group-name').focus();
    }

    function closeGroupForm() {
        document.getElementById('community-create-group-form')?.classList.add('community-hidden');
        document.getElementById('toggle-create-group')?.setAttribute('aria-expanded', 'false');
    }

    async function loadNotifications() {
        const host = document.getElementById('community-notifications');
        if (!host || !session) return;
        host.innerHTML = '<p class="community-username">កំពុងផ្ទុកការជូនដំណឹង…</p>';
        const { data: notifications, error } = await getClient().from('notifications')
            .select('id,actor_id,kind,entity_id,payload,read_at,created_at')
            .eq('user_id', session.user.id)
            .order('created_at', { ascending: false })
            .limit(50);
        if (error) {
            host.innerHTML = statusMarkup('សូមដំណើរការ supabase/community.sql កំណែថ្មី ដើម្បីបើក Notifications និង Groups។', 'error');
            return;
        }
        const rows = notifications || [];
        const unreadCount = rows.filter((row) => !row.read_at).length;
        const badge = document.getElementById('community-notification-count');
        [badge, document.getElementById('mobile-notification-count')].filter(Boolean).forEach((item) => {
            item.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
            item.classList.toggle('community-hidden', unreadCount === 0);
        });
        const actorIds = [...new Set(rows.map((row) => row.actor_id).filter(Boolean))];
        let actors = [];
        if (actorIds.length) {
            const { data } = await getClient().from('profiles')
                .select('user_id,username,display_name,avatar_url,profile_background')
                .in('user_id', actorIds);
            actors = data || [];
        }
        const actorById = new Map(actors.map((profile) => [profile.user_id, profile]));
        const messages = {
            friend_request: 'បានផ្ញើសំណើមិត្តភក្តិមកអ្នក',
            friend_accepted: 'បានទទួលយកសំណើមិត្តភក្តិរបស់អ្នក',
            group_invite: `បានបន្ថែមអ្នកទៅក្នុងគ្រុប ${rows.find((item) => item.kind === 'group_invite')?.payload?.group_name || ''}`,
            group_message: 'មានសារថ្មីក្នុងគ្រុប'
        };
        host.innerHTML = rows.map((row) => {
            const actor = actorById.get(row.actor_id);
            const text = row.kind === 'group_invite'
                ? `បានបន្ថែមអ្នកទៅក្នុងគ្រុប ${row.payload?.group_name || ''}`
                : row.kind === 'group_message'
                    ? `បានផ្ញើសារក្នុងគ្រុប${row.payload?.preview ? `៖ ${row.payload.preview}` : ''}`
                    : messages[row.kind] || 'សកម្មភាពថ្មី';
            return `<button type="button" class="community-notification ${row.read_at ? '' : 'is-unread'}" data-notification-id="${escape(row.id)}" data-kind="${escape(row.kind)}" data-entity-id="${escape(row.entity_id || '')}" data-actor-id="${escape(row.actor_id || '')}">
                ${profileImage(actor, 'community-notification-avatar')}
                <span class="community-notification-copy"><strong>${escape(actor?.display_name || 'Nato Novex')}</strong><span>${escape(text)}</span><time>${escape(new Intl.DateTimeFormat('km-KH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(row.created_at)))}</time></span>
                ${row.read_at ? '' : '<span class="community-notification-dot" aria-label="មិនទាន់អាន"></span>'}
            </button>`;
        }).join('') || '<p class="community-empty-state">មិនទាន់មានការជូនដំណឹងទេ។</p>';
        host.querySelectorAll('[data-notification-id]').forEach((button) => {
            button.addEventListener('click', () => activateNotification(button));
        });
    }

    async function activateNotification(button) {
        const notificationId = button.dataset.notificationId;
        const kind = button.dataset.kind;
        const entityId = button.dataset.entityId;
        const actorId = button.dataset.actorId;
        if (button.classList.contains('is-unread')) {
            await getClient().from('notifications').update({ read_at: new Date().toISOString() })
                .eq('id', notificationId).eq('user_id', session.user.id);
            loadNotifications();
        }
        if (kind === 'group_invite' || kind === 'group_message') {
            switchSocialTab('friends');
            return openGroup(entityId);
        }
        if (kind === 'friend_request') {
            switchSocialTab('friends');
            await renderSocialLists();
        }
        loadNotifications();
        if (actorId) openProfile(actorId);
    }

    async function createGroup(event) {
        event.preventDefault();
        const form = event.currentTarget;
        const submit = form.querySelector('button[type="submit"]');
        const name = document.getElementById('community-group-name').value.trim();
        const description = document.getElementById('community-group-description').value.trim();
        submit.disabled = true;
        const { data: group, error: groupError } = await getClient().from('social_groups')
            .insert({ name, description, owner_id: session.user.id })
            .select('id').single();
        if (groupError) {
            submit.disabled = false;
            return setSocialFeedback('មិនអាចបង្កើតគ្រុបបានទេ។ សូមដំណើរការ community.sql កំណែថ្មីក្នុង Supabase។', 'error');
        }
        const { error: memberError } = await getClient().from('social_group_members')
            .insert({ group_id: group.id, user_id: session.user.id, role: 'owner' });
        submit.disabled = false;
        if (memberError) {
            await getClient().from('social_groups').delete().eq('id', group.id);
            return setSocialFeedback(memberError.message, 'error');
        }
        form.reset();
        await loadGroups();
        switchSocialTab('friends');
        setSocialFeedback('បានបង្កើតគ្រុបរួចរាល់។', 'success');
        openGroup(group.id);
    }

    function setSocialFeedback(text, type = '') {
        const target = document.querySelector(`[data-social-view="${activeSocialTab}"] [data-social-feedback]`);
        if (target) target.innerHTML = statusMarkup(text, type);
    }

    async function loadGroups() {
        const host = document.getElementById('community-groups');
        if (!host || !session) return;
        const { data: memberships, error } = await getClient().from('social_group_members')
            .select('group_id,role,joined_at')
            .eq('user_id', session.user.id)
            .order('joined_at', { ascending: false });
        if (error) {
            host.innerHTML = statusMarkup('សូមដំណើរការ community.sql កំណែថ្មី ដើម្បីបើក Groups។', 'error');
            return;
        }
        const ids = (memberships || []).map((membership) => membership.group_id);
        let groups = [];
        if (ids.length) {
            const result = await getClient().from('social_groups').select('id,name,description,owner_id,created_at').in('id', ids);
            if (result.error) {
                host.innerHTML = statusMarkup(result.error.message, 'error');
                return;
            }
            groups = result.data || [];
        }
        host.innerHTML = groups.map((group) => `<button type="button" class="community-group-card" data-open-group="${escape(group.id)}">
            <span class="community-group-icon"><i class="fa-solid fa-users"></i></span>
            <span class="community-group-copy"><strong>${escape(group.name)}</strong><small>${escape(group.description || 'គ្រុបមិត្តភក្តិ')}</small></span>
            <i class="fa-solid fa-chevron-right" aria-hidden="true"></i>
        </button>`).join('') || '<p class="community-empty-state">មិនទាន់មានគ្រុបទេ។ ចុច “បង្កើតគ្រុប” ខាងលើដើម្បីចាប់ផ្ដើម។</p>';
        host.querySelectorAll('[data-open-group]').forEach((button) => button.addEventListener('click', () => openGroup(button.dataset.openGroup)));
    }

    async function openGroup(groupId) {
        activeGroupId = groupId;
        switchSocialTab('friends');
        const panel = document.getElementById('community-group-detail');
        if (!panel) return;
        panel.classList.remove('community-hidden');
        panel.innerHTML = '<p class="community-username">កំពុងបើកគ្រុប…</p>';
        const db = getClient();
        const [groupResult, membersResult, messagesResult] = await Promise.all([
            db.from('social_groups').select('id,name,description,owner_id').eq('id', groupId).single(),
            db.from('social_group_members').select('user_id,role').eq('group_id', groupId),
            db.from('social_group_messages').select('id,user_id,body,created_at').eq('group_id', groupId).order('created_at', { ascending: true }).limit(100)
        ]);
        if (groupResult.error || membersResult.error || messagesResult.error) {
            panel.innerHTML = statusMarkup((groupResult.error || membersResult.error || messagesResult.error).message, 'error');
            return;
        }
        const memberIds = [...new Set((membersResult.data || []).map((member) => member.user_id))];
        const { data: profiles } = memberIds.length
            ? await db.from('profiles').select('user_id,username,display_name,avatar_url,profile_background').in('user_id', memberIds)
            : { data: [] };
        const profileById = new Map((profiles || []).map((profile) => [profile.user_id, profile]));
        const messages = (messagesResult.data || []).map((message) => {
            const author = profileById.get(message.user_id);
            return `<article class="community-group-message">${profileImage(author)}<div><strong>${escape(author?.display_name || 'សមាជិក')}</strong><p>${escape(message.body)}</p><time>${escape(new Intl.DateTimeFormat('km-KH', { timeStyle: 'short' }).format(new Date(message.created_at)))}</time></div></article>`;
        }).join('') || '<p class="community-empty-state">ចាប់ផ្តើមសន្ទនាក្នុងគ្រុបនេះ។</p>';
        const members = (membersResult.data || []).map((member) => {
            const profile = profileById.get(member.user_id);
            return `<span class="community-group-member">${profileImage(profile, 'community-group-member-avatar')}<span>${escape(profile?.display_name || 'សមាជិក')}</span></span>`;
        }).join('');
        const { data: acceptedRelations } = await db.from('friend_requests')
            .select('requester_id,target_id')
            .or(`requester_id.eq.${session.user.id},target_id.eq.${session.user.id}`)
            .eq('status', 'accepted');
        const friendIds = [...new Set((acceptedRelations || [])
            .map((row) => row.requester_id === session.user.id ? row.target_id : row.requester_id)
            .filter((id) => !memberIds.includes(id)))];
        const { data: friends } = friendIds.length
            ? await db.from('profiles').select('user_id,username,display_name').in('user_id', friendIds)
            : { data: [] };
        panel.innerHTML = `
            <header class="community-group-detail-header">
                <button id="close-group-detail" class="community-icon-button" type="button" aria-label="ត្រឡប់ទៅបញ្ជីគ្រុប"><i class="fa-solid fa-arrow-left"></i></button>
                <div><h3>${escape(groupResult.data.name)}</h3><p>${escape(groupResult.data.description || '')}</p></div>
                <button id="refresh-group-detail" class="community-icon-button" type="button" aria-label="ផ្ទុកសារឡើងវិញ"><i class="fa-solid fa-rotate"></i></button>
            </header>
            <details class="community-group-members"><summary>សមាជិក (${memberIds.length})</summary><div class="community-group-member-list">${members}</div></details>
            ${groupResult.data.owner_id === session.user.id && friends?.length ? `<form id="community-group-invite-form" class="community-row community-group-invite"><select id="community-group-friend" aria-label="ជ្រើសមិត្តដើម្បីអញ្ជើញ"><option value="">អញ្ជើញមិត្ត...</option>${friends.map((friend) => `<option value="${escape(friend.user_id)}">${escape(friend.display_name)} (@${escape(friend.username)})</option>`).join('')}</select><button class="community-button" type="submit"><i class="fa-solid fa-user-plus"></i></button></form>` : ''}
            <div class="community-group-messages">${messages}</div>
            <form id="community-group-message-form" class="community-comment-form"><textarea id="community-group-message" maxlength="1500" required placeholder="សរសេរសារក្នុងគ្រុប..."></textarea><button class="community-button" type="submit" aria-label="ផ្ញើសារ"><i class="fa-solid fa-paper-plane"></i></button></form>
            <div id="community-group-feedback"></div>
        `;
        document.getElementById('close-group-detail').addEventListener('click', () => { activeGroupId = null; panel.classList.add('community-hidden'); });
        document.getElementById('refresh-group-detail').addEventListener('click', () => openGroup(activeGroupId));
        document.getElementById('community-group-invite-form')?.addEventListener('submit', inviteGroupFriend);
        document.getElementById('community-group-message-form').addEventListener('submit', sendGroupMessage);
        panel.querySelectorAll('.community-group-message [data-profile-id]').forEach((button) => button.addEventListener('click', () => openProfile(button.dataset.profileId)));
    }

    async function inviteGroupFriend(event) {
        event.preventDefault();
        const userId = document.getElementById('community-group-friend').value;
        if (!userId || !activeGroupId) return;
        const { error } = await getClient().from('social_group_members').insert({ group_id: activeGroupId, user_id: userId, role: 'member' });
        if (error) return setSocialFeedback(error.message, 'error');
        await openGroup(activeGroupId);
        setSocialFeedback('បានអញ្ជើញមិត្តចូលគ្រុប។', 'success');
    }

    async function sendGroupMessage(event) {
        event.preventDefault();
        const input = document.getElementById('community-group-message');
        const body = input?.value.trim();
        if (!body || !activeGroupId) return;
        const { error } = await getClient().from('social_group_messages').insert({ group_id: activeGroupId, user_id: session.user.id, body });
        if (error) {
            const feedback = document.getElementById('community-group-feedback');
            if (feedback) feedback.innerHTML = statusMarkup(error.message, 'error');
            return;
        }
        await openGroup(activeGroupId);
        const messages = document.querySelector('.community-group-messages');
        messages?.scrollTo({ top: messages.scrollHeight, behavior: 'smooth' });
    }

    async function sendFriendRequest(targetId) {
        const { error } = await getClient().from('friend_requests').insert({ requester_id: session.user.id, target_id: targetId });
        if (error) return setFeedback(error.message.includes('duplicate') ? 'បានផ្ញើសំណើនេះរួចហើយ។' : error.message, 'error');
        setFeedback('បានផ្ញើសំណើមិត្តភាព។', 'success');
    }

    async function answerFriendRequest(requestId, accept, returnTo) {
        const { error } = await getClient().rpc('respond_to_friend_request', { p_request_id: requestId, p_accept: accept });
        if (error) return setFeedback(error.message, 'error');
        if (returnTo) return openProfile(returnTo);
        await renderSocialLists();
        await loadNotifications();
    }

    function previewCommentAttachment(event, articleKey) {
        const file = event.target.files?.[0];
        if (!file) return;
        if (!avatarTypes.has(file.type) || file.size > 5 * 1024 * 1024) {
            event.target.value = '';
            return setFeedback('សូមជ្រើសរូប JPEG, PNG, WebP, GIF ឬ AVIF មិនលើស 5 MB។', 'error');
        }
        commentAttachmentFile = file;
        if (commentAttachmentPreviewUrl) URL.revokeObjectURL(commentAttachmentPreviewUrl);
        commentAttachmentPreviewUrl = URL.createObjectURL(file);
        const preview = document.getElementById('article-comment-preview');
        if (preview) preview.innerHTML = `<img src="${commentAttachmentPreviewUrl}" alt="រូបមតិ"><button type="button" class="community-comment-action" id="remove-comment-attachment">លុបរូប</button>`;
        document.getElementById('remove-comment-attachment')?.addEventListener('click', () => {
            commentAttachmentFile = null;
            URL.revokeObjectURL(commentAttachmentPreviewUrl);
            commentAttachmentPreviewUrl = null;
            openArticleComments(articleKey);
        });
    }

    async function sendArticleComment(event, articleKey) {
        event.preventDefault();
        const db = getClient();
        const body = document.getElementById('article-comment-text')?.value.trim();
        if (!body && !commentAttachmentFile) return;
        let imageUrl = null;
        if (commentAttachmentFile) {
            const fileId = window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
            const extension = ({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','image/avif':'avif'})[commentAttachmentFile.type];
            const path = `${session.user.id}/${fileId}.${extension}`;
            const { error: uploadError } = await db.storage.from('article-comment-images').upload(path, commentAttachmentFile, { contentType: commentAttachmentFile.type, upsert: false });
            if (uploadError) {
                const feedback = document.getElementById('article-comment-feedback');
                if (feedback) feedback.innerHTML = statusMarkup(`អាប់ឡូតរូបមិនបាន៖ ${uploadError.message}`, 'error');
                return;
            }
            imageUrl = db.storage.from('article-comment-images').getPublicUrl(path).data.publicUrl;
        }
        const { error } = await db.from('article_comments').insert({ article_key: String(articleKey), user_id: session.user.id, body: body || 'បានផ្ញើរូបភាព', image_url: imageUrl, parent_id: commentReplyTarget?.id || null });
        if (error) {
            const feedback = document.getElementById('article-comment-feedback');
            if (feedback) feedback.innerHTML = statusMarkup(error.message, 'error');
            return;
        }
        commentReplyTarget = null;
        commentAttachmentFile = null;
        if (commentAttachmentPreviewUrl) URL.revokeObjectURL(commentAttachmentPreviewUrl);
        commentAttachmentPreviewUrl = null;
        await openArticleComments(articleKey);
    }

    async function toggleCommentReaction(commentId, emoji, articleKey) {
        if (!session || !commentId) return;
        const db = getClient();
        const existing = await db.from('article_comment_reactions').select('emoji').eq('comment_id', commentId).eq('user_id', session.user.id).eq('emoji', emoji).maybeSingle();
        if (existing.error) return;
        if (existing.data) await db.from('article_comment_reactions').delete().eq('comment_id', commentId).eq('user_id', session.user.id).eq('emoji', emoji);
        else await db.from('article_comment_reactions').insert({ comment_id: commentId, user_id: session.user.id, emoji });
        await openArticleComments(articleKey);
    }

    async function openArticleComments(articleKey) {
        ensureCommentsDrawer();
        const panel = document.getElementById('article-comments-drawer-body');
        if (!panel) return;
        panel.innerHTML = '<p class="community-username">កំពុងផ្ទុកមតិយោបល់…</p>';
        const db = getClient();
        if (!db) return;
        const { data: comments, error } = await db.from('article_comments').select('id,user_id,parent_id,image_url,body,created_at').eq('article_key', String(articleKey)).eq('is_hidden', false).order('created_at', { ascending: true }).limit(200);
        if (error) return panel.innerHTML = statusMarkup('សូមដំណើរការ community.sql និង storage_setup.sql ក្នុង Supabase។', 'error');
        const rows = comments || [];
        const ids = [...new Set(rows.map(row => row.user_id))];
        const { data: profiles } = ids.length ? await db.from('profiles').select('user_id,username,display_name,avatar_url,profile_background').in('user_id', ids) : { data: [] };
        const profileById = new Map((profiles || []).map(profile => [profile.user_id, profile]));
        const commentIds = rows.map(row => row.id);
        const { data: reactions } = commentIds.length ? await db.from('article_comment_reactions').select('comment_id,emoji').in('comment_id', commentIds) : { data: [] };
        const countsByComment = new Map();
        (reactions || []).forEach(reaction => {
            const map = countsByComment.get(reaction.comment_id) || new Map();
            map.set(reaction.emoji, (map.get(reaction.emoji) || 0) + 1);
            countsByComment.set(reaction.comment_id, map);
        });
        const renderComment = comment => {
            const profile = profileById.get(comment.user_id);
            const date = new Intl.DateTimeFormat('km-KH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(comment.created_at));
            const counts = countsByComment.get(comment.id) || new Map();
            const reactionButtons = [...counts].map(([emoji, count]) => `<button type="button" class="community-comment-action" data-react-comment="${escape(comment.id)}" data-react-emoji="${escape(emoji)}">${escape(emoji)} ${count}</button>`).join('');
            const canDelete = session?.user?.id === comment.user_id;
            return `<article class="community-comment ${comment.parent_id ? 'is-reply' : ''}">${profileImage(profile)}<div class="community-comment-main"><div class="community-comment-meta"><button type="button" data-profile-id="${escape(comment.user_id)}">${escape(profile?.display_name || 'សមាជិក')}</button><span class="community-username">@${escape(profile?.username || '')}</span><time>${escape(date)}</time>${canDelete ? `<button type="button" class="community-comment-action" data-delete-comment="${escape(comment.id)}">លុប</button>` : ''}</div><p class="community-comment-body">${escape(comment.body)}</p>${comment.image_url ? `<img class="community-comment-image" src="${escape(comment.image_url)}" alt="រូបភ្ជាប់មតិ">` : ''}<div class="community-comment-actions">${session ? `<button type="button" class="community-comment-action" data-reply-comment="${escape(comment.id)}" data-reply-name="${escape(profile?.display_name || 'សមាជិក')}">ឆ្លើយតប</button><button type="button" class="community-comment-action" data-open-reactions="${escape(comment.id)}">😀 ប្រតិកម្ម</button>` : ''}${reactionButtons}</div></div></article>`;
        };
        const roots = rows.filter(row => !row.parent_id);
        const html = roots.map(root => renderComment(root) + rows.filter(row => row.parent_id === root.id).map(renderComment).join('')).join('') || '<p class="community-empty-state">មិនទាន់មានមតិយោបល់ទេ។</p>';
        document.getElementById('article-comments-title').textContent = `មតិយោបល់ (${rows.length})`;
        panel.innerHTML = `<div class="community-list">${html}</div>${session ? `<div class="community-comment-composer"><form id="article-comment-form" class="community-comment-form">${commentReplyTarget ? `<div class="community-replying-to">កំពុងឆ្លើយតប ${escape(commentReplyTarget.name)} <button type="button" id="cancel-comment-reply">បោះបង់</button></div>` : ''}<textarea id="article-comment-text" maxlength="1500" required placeholder="សរសេរមតិរបស់អ្នក…"></textarea><button class="community-button" type="submit" aria-label="ផ្ញើមតិ"><i class="fa-solid fa-paper-plane"></i></button></form><div class="community-comment-tools"><label class="community-tool-button" title="ជ្រើសរូប"><i class="fa-solid fa-image"></i><input id="article-comment-image-file" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif"></label><label class="community-tool-button" title="ថតរូប"><i class="fa-solid fa-camera"></i><input id="article-comment-camera-file" type="file" accept="image/*" capture="environment"></label></div><div id="article-comment-preview" class="community-comment-preview"></div></div>` : '<button id="comment-sign-in" class="community-button secondary" type="button"><i class="fa-brands fa-google"></i> ចូល Google ដើម្បីបញ្ចេញមតិ</button>'}<div id="article-comment-feedback"></div><div id="comment-reaction-picker" class="community-reaction-picker">${['❤️','😂','😮','😢','👍','🔥'].map(emoji => `<button type="button" data-pick-reaction="${emoji}">${emoji}</button>`).join('')}</div>`;
        bindProfileLinks(panel);
        panel.querySelector('#comment-sign-in')?.addEventListener('click', () => { closeArticleCommentsDrawer(); renderSignedOut(); });
        panel.querySelectorAll('[data-delete-comment]').forEach(button => button.addEventListener('click', () => deleteComment(button.dataset.deleteComment, articleKey)));
        panel.querySelectorAll('[data-reply-comment]').forEach(button => button.addEventListener('click', () => { commentReplyTarget = { id: button.dataset.replyComment, name: button.dataset.replyName }; openArticleComments(articleKey); }));
        panel.querySelector('#cancel-comment-reply')?.addEventListener('click', () => { commentReplyTarget = null; openArticleComments(articleKey); });
        panel.querySelectorAll('[data-open-reactions]').forEach(button => button.addEventListener('click', () => { const picker = panel.querySelector('#comment-reaction-picker'); picker.dataset.commentId = button.dataset.openReactions; picker.classList.toggle('is-open'); }));
        panel.querySelectorAll('[data-react-comment]').forEach(button => button.addEventListener('click', () => toggleCommentReaction(button.dataset.reactComment, button.dataset.reactEmoji, articleKey)));
        panel.querySelectorAll('[data-pick-reaction]').forEach(button => button.addEventListener('click', () => toggleCommentReaction(panel.querySelector('#comment-reaction-picker').dataset.commentId, button.dataset.pickReaction, articleKey)));
        [panel.querySelector('#article-comment-image-file'), panel.querySelector('#article-comment-camera-file')].filter(Boolean).forEach(input => input.addEventListener('change', event => previewCommentAttachment(event, articleKey)));
        panel.querySelector('#article-comment-form')?.addEventListener('submit', event => sendArticleComment(event, articleKey));
    }

    async function deleteComment(commentId, articleKey) {
        await getClient().from('article_comments').delete().eq('id', commentId).eq('user_id', session.user.id);
        await openArticleComments(articleKey);
    }

    function renderArticleComments(articleKey) { openArticleCommentsDrawer(articleKey); }

    function renderAccountButton() {
        const button = document.getElementById('community-account-button');
        if (!button) return;
        document.body.classList.add('has-mobile-social-nav');
        if (session && ownProfile) {
            const avatar = safeImage(ownProfile.avatar_url);
            button.innerHTML = `${avatar ? `<img src="${escape(avatar)}" alt="">` : '<i class="fa-regular fa-user"></i>'}<span class="community-account-label">${escape(ownProfile.display_name)}</span>`;
        } else {
            button.innerHTML = '<i class="fa-regular fa-user" aria-hidden="true"></i><span class="community-account-label">ចូលគណនី</span>';
        }
    }

    function initializeCommunity() {
        ensureModal(); ensureAccountButton(); ensureMobileSocialNav();
        const db = getClient();
        if (!db) return;
        db.auth.getSession().then(async ({ data }) => {
            session = data.session;
            window.updateAdminEntryVisibility?.(session?.user || null);
            ownProfile = session ? await fetchProfile(session.user.id).catch(() => null) : null;
            renderAccountButton();
            if (session) await requireProfileOnboarding();
        });
        db.auth.onAuthStateChange((_event, newSession) => {
            setTimeout(async () => {
                session = newSession;
                window.updateAdminEntryVisibility?.(session?.user || null);
                ownProfile = session ? await fetchProfile(session.user.id).catch(() => null) : null;
                renderAccountButton();
                if (session) await requireProfileOnboarding();
                if (activeCommentArticleKey && document.getElementById('article-comments-drawer')?.classList.contains('is-open')) openArticleComments(activeCommentArticleKey);
            }, 0);
        });
    }

    window.renderArticleComments = renderArticleComments;
    window.openArticleCommentsDrawer = openArticleCommentsDrawer;
    window.openCommunityProfile = openProfile;
    window.openCommunitySignIn = renderSignedOut;
    document.addEventListener('DOMContentLoaded', initializeCommunity, { once: true });
})();
