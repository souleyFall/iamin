import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AcceptInvitation } from './screens/AcceptInvitation';
import { AskAccount } from './screens/AskAccount';
import { CheckIn } from './screens/CheckIn';
import { Copy } from './screens/Copy';
import { Draw } from './screens/Draw';
import { Feedback } from './screens/Feedback';
import { ForgotPassword } from './screens/ForgotPassword';
import { FeedbackInbox } from './screens/FeedbackInbox';
import { GroupScreen } from './screens/GroupScreen';
import { Journal } from './screens/Journal';
import { Login } from './screens/Login';
import { Me } from './screens/Me';
import { NewGroup } from './screens/NewGroup';
import { NewTournament } from './screens/NewTournament';
import { Overview } from './screens/Overview';
import { Play } from './screens/Play';
import { Privacy } from './screens/Privacy';
import { PublicTournament } from './screens/PublicTournament';
import { Registrations } from './screens/Registrations';
import { ResetPassword } from './screens/ResetPassword';
import { ResetTickets } from './screens/ResetTickets';
import { Security } from './screens/Security';
import { SuperAdmins } from './screens/SuperAdmins';
import { TournamentLayout } from './screens/TournamentLayout';
import { Tournaments } from './screens/Tournaments';

export function App() {
  return (
    <Routes>
      <Route path="/connexion" element={<Login />} />
      <Route path="/creer-un-compte" element={<AskAccount />} />
      <Route path="/t/:slug" element={<PublicTournament />} />
      <Route path="/invitation/:token" element={<AcceptInvitation />} />
      <Route path="/mot-de-passe-oublie" element={<ForgotPassword />} />
      <Route path="/reinitialisation/:token" element={<ResetPassword />} />
      <Route path="/avis" element={<Feedback />} />
      <Route path="/confidentialite" element={<Privacy />} />
      <Route element={<Layout />}>
        <Route index element={<Tournaments />} />
        <Route path="nouveau" element={<NewTournament />} />
        <Route path="groupe" element={<GroupScreen />} />
        <Route path="groupe/nouveau" element={<NewGroup />} />
        <Route path="apercu" element={<Overview />} />
        <Route path="super-admins" element={<SuperAdmins />} />
        <Route path="tickets" element={<ResetTickets />} />
        <Route path="retours" element={<FeedbackInbox />} />
        <Route path="securite" element={<Security />} />
        <Route path="moi" element={<Me />} />
        <Route path="tournois/:tournamentId" element={<TournamentLayout />}>
          <Route index element={<Navigate to="inscrits" replace />} />
          <Route path="inscrits" element={<Registrations />} />
          <Route path="pointage" element={<CheckIn />} />
          <Route path="tirage" element={<Draw />} />
          <Route path="jeu" element={<Play />} />
          <Route path="journal" element={<Journal />} />
          <Route path="copier" element={<Copy />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
