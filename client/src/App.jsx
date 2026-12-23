import { Suspense, lazy } from 'react';
import Intro from './components/Intro';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Spinner } from './components/ui';
import PublicLayout from './layouts/PublicLayout';
import AppLayout from './layouts/AppLayout';
// public portal
import Home from './pages/public/Home';
const Archive = lazy(() => import('./pages/public/Archive'));
const Issue = lazy(() => import('./pages/public/Issue'));
const Article = lazy(() => import('./pages/public/Article'));
const Search = lazy(() => import('./pages/public/Search'));
const CmsPage = lazy(() => import('./pages/public/CmsPage'));
const Announcements = lazy(() => import('./pages/public/Announcements'));
const EditorialTeam = lazy(() => import('./pages/public/EditorialTeam'));
const Statistics = lazy(() => import('./pages/public/Statistics'));
const AcceptedAbstracts = lazy(() => import('./pages/public/AcceptedAbstracts'));
const Track = lazy(() => import('./pages/public/Track'));
const AuthorProfile = lazy(() => import('./pages/public/AuthorProfile'));
const SubmitManuscript = lazy(() => import('./pages/public/SubmitManuscript'));
// auth
import Login from './pages/auth/Login';
const Forgot = lazy(() => import('./pages/auth/Forgot'));
const Register = lazy(() => import('./pages/auth/Register'));
const ChangePassword = lazy(() => import('./pages/auth/ChangePassword'));
// workspace – journal
const Dashboard = lazy(() => import('./pages/app/Dashboard'));
const Manuscripts = lazy(() => import('./pages/app/Manuscripts'));
const ManuscriptDetail = lazy(() => import('./pages/app/ManuscriptDetail'));
const Reviews = lazy(() => import('./pages/app/Reviews'));
const ReviewWorkspace = lazy(() => import('./pages/app/ReviewWorkspace'));
const Publish = lazy(() => import('./pages/app/Publish'));
const Volumes = lazy(() => import('./pages/app/Volumes'));
const Articles = lazy(() => import('./pages/app/Articles'));
const ArticleForm = lazy(() => import('./pages/app/ArticleForm'));
const Reports = lazy(() => import('./pages/app/Reports'));
const Profile = lazy(() => import('./pages/app/Profile'));
// workspace – research & events
const Proposals = lazy(() => import('./pages/app/Proposals'));
const ProposalForm = lazy(() => import('./pages/app/ProposalForm'));
const ProposalDetail = lazy(() => import('./pages/app/ProposalDetail'));
const Abstracts = lazy(() => import('./pages/app/Abstracts'));
const AbstractForm = lazy(() => import('./pages/app/AbstractForm'));
const AbstractDetail = lazy(() => import('./pages/app/AbstractDetail'));
const Events = lazy(() => import('./pages/app/Events'));
// administration
const Users = lazy(() => import('./pages/admin/Users'));
const RegistrationRequests = lazy(() => import('./pages/admin/RegistrationRequests'));
const Roles = lazy(() => import('./pages/admin/Roles'));
const Masters = lazy(() => import('./pages/admin/Masters'));
const Tat = lazy(() => import('./pages/admin/Tat'));
const Workflows = lazy(() => import('./pages/admin/Workflows'));
const Endorsement = lazy(() => import('./pages/admin/Endorsement'));
const Cms = lazy(() => import('./pages/admin/Cms'));
const SiteConfig = lazy(() => import('./pages/admin/SiteConfig'));
const Audit = lazy(() => import('./pages/admin/Audit'));
const ReportSchedules = lazy(() => import('./pages/admin/ReportSchedules'));

export default function App() {
  return (
    <>
    <Intro />
    <Suspense fallback={<Spinner />}>
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<Home />} />
        <Route path="archive" element={<Archive />} />
        <Route path="issues/:id" element={<Issue />} />
        <Route path="articles/:id" element={<Article />} />
        <Route path="search" element={<Search />} />
        <Route path="page/:slug" element={<CmsPage />} />
        <Route path="announcements" element={<Announcements />} />
        <Route path="editorial-team" element={<EditorialTeam />} />
        <Route path="statistics" element={<Statistics />} />
        <Route path="abstracts" element={<AcceptedAbstracts />} />
        <Route path="track" element={<Track />} />
        <Route path="authors/:id" element={<AuthorProfile />} />
        <Route path="submit" element={<SubmitManuscript />} />
        <Route path="login" element={<Login />} />
        <Route path="forgot-password" element={<Forgot />} />
        <Route path="register" element={<Register />} />
      </Route>
      <Route path="app" element={<AppLayout />}>
        <Route index element={<Dashboard />} />
        <Route path="change-password" element={<ChangePassword />} />
        <Route path="profile" element={<Profile />} />
        <Route path="manuscripts" element={<Manuscripts />} />
        <Route path="manuscripts/:id" element={<ManuscriptDetail />} />
        <Route path="reviews" element={<Reviews />} />
        <Route path="reviews/:id" element={<ReviewWorkspace />} />
        <Route path="publish" element={<Publish />} />
        <Route path="publish/volumes" element={<Volumes />} />
        <Route path="publish/articles" element={<Articles />} />
        <Route path="publish/articles/new" element={<ArticleForm />} />
        <Route path="publish/articles/:id" element={<ArticleForm />} />
        <Route path="reports" element={<Reports />} />
        <Route path="proposals" element={<Proposals />} />
        <Route path="proposals/new" element={<ProposalForm />} />
        <Route path="proposals/:id/edit" element={<ProposalForm />} />
        <Route path="proposals/:id" element={<ProposalDetail />} />
        <Route path="abstracts" element={<Abstracts />} />
        <Route path="abstracts/new" element={<AbstractForm />} />
        <Route path="abstracts/:id/edit" element={<AbstractForm />} />
        <Route path="abstracts/:id" element={<AbstractDetail />} />
        <Route path="events" element={<Events />} />
        <Route path="admin/users" element={<Users />} />
        <Route path="admin/registration-requests" element={<RegistrationRequests />} />
        <Route path="admin/roles" element={<Roles />} />
        <Route path="admin/masters" element={<Masters />} />
        <Route path="admin/tat" element={<Tat />} />
        <Route path="admin/workflows" element={<Workflows />} />
        <Route path="admin/endorsement" element={<Endorsement />} />
        <Route path="admin/cms" element={<Cms />} />
        <Route path="admin/site-config" element={<SiteConfig />} />
        <Route path="admin/audit" element={<Audit />} />
        <Route path="admin/report-schedules" element={<ReportSchedules />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
    </>
  );
}
