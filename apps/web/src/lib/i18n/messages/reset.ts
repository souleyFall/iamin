import { defineMessages } from './types';

/** Mot de passe oublié : demande, page du lien, tickets du propriétaire. */
export const reset = defineMessages({
  'reset.forgot': ['Mot de passe oublié ?', 'Forgot your password?', '¿Olvidaste la contraseña?'],
  'reset.askTitle': ['Mot de passe oublié', 'Forgotten password', 'Contraseña olvidada'],
  'reset.askHint': [
    'Le responsable de la plateforme vérifie ton identité sur Plato, puis t’envoie un lien valable une heure.',
    'The platform owner checks your identity on Plato, then sends you a link valid for one hour.',
    'El responsable de la plataforma comprueba tu identidad en Plato y te envía un enlace válido una hora.',
  ],
  'reset.ask': ['Envoyer la demande', 'Send the request', 'Enviar la solicitud'],
  'reset.asked': [
    'Si ce compte existe, la demande est enregistrée. Tu seras contacté sur Plato.',
    'If this account exists, the request is recorded. You will be contacted on Plato.',
    'Si esta cuenta existe, la solicitud queda registrada. Te contactarán en Plato.',
  ],
  'reset.toLogin': ['Retour à la connexion', 'Back to sign-in', 'Volver al inicio de sesión'],
  'reset.newTitle': ['Nouveau mot de passe', 'New password', 'Nueva contraseña'],
  'reset.newHint': [
    '12 caractères au moins.',
    'At least 12 characters.',
    'Al menos 12 caracteres.',
  ],
  'reset.confirm': ['Confirmer le mot de passe', 'Confirm the password', 'Confirmar la contraseña'],
  'reset.mismatch': [
    'Les deux mots de passe ne correspondent pas.',
    'The two passwords do not match.',
    'Las dos contraseñas no coinciden.',
  ],
  'reset.submit': ['Changer le mot de passe', 'Change the password', 'Cambiar la contraseña'],
  'reset.done': [
    'Mot de passe changé. Les sessions ouvertes ont été fermées.',
    'Password changed. Open sessions have been closed.',
    'Contraseña cambiada. Las sesiones abiertas se han cerrado.',
  ],
  'tickets.title': ['Mots de passe oubliés', 'Forgotten passwords', 'Contraseñas olvidadas'],
  'tickets.reason': [
    'Émettre ou classer un lien demande ton code.',
    'Issuing or closing a link requires your code.',
    'Emitir o cerrar un enlace requiere tu código.',
  ],
  'tickets.check': [
    'Vérifie l’identité sur Plato avant d’émettre un lien, puis envoie-le uniquement à ce pseudo.',
    'Check the identity on Plato before issuing a link, then send it to that username only.',
    'Comprueba la identidad en Plato antes de emitir un enlace y envíalo solo a ese usuario.',
  ],
  'tickets.empty': ['Aucune demande en attente.', 'No pending request.', 'No hay solicitudes.'],
  'tickets.plato': ['Pseudo Plato : {name}', 'Plato username: {name}', 'Usuario de Plato: {name}'],
  'tickets.askedOn': ['Demandé le {date}', 'Requested on {date}', 'Solicitado el {date}'],
  'tickets.issued': ['Lien déjà émis', 'Link already issued', 'Enlace ya emitido'],
  'tickets.issue': ['Émettre un lien', 'Issue a link', 'Emitir un enlace'],
  'tickets.reissue': ['Émettre un autre lien', 'Issue another link', 'Emitir otro enlace'],
  'tickets.link': ['Lien à transmettre', 'Link to send', 'Enlace para enviar'],
  'tickets.once': [
    'Valable une heure, utilisable une fois. Il ne sera plus affiché après avoir quitté cet écran.',
    'Valid for one hour, single use. It will not be shown again after you leave this screen.',
    'Válido una hora, un solo uso. No se volverá a mostrar al salir de esta pantalla.',
  ],
  'tickets.close': ['Classer', 'Close', 'Cerrar'],
  'tickets.closeConfirm': ['Classer la demande ?', 'Close the request?', '¿Cerrar la solicitud?'],
});
