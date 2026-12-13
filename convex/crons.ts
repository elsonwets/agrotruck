import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Sessions expirées et vieux compteurs de tentatives : supprimés toutes les 15 minutes (les requêtes ne lisent pas
// l'horloge : une session expirée reste lisible au plus jusqu'au passage suivant).
crons.interval("purge expired sessions", { minutes: 15 }, internal.auth.purgeExpired, {});

// Liens de suivi expirés (7 jours) : supprimés toutes les heures.
crons.interval("purge expired tracking links", { hours: 1 }, internal.tracking.purgeExpiredLinks, {});

// Photos envoyées mais jamais publiées : supprimées après 24 h (audit H4).
crons.interval("purge unattached uploads", { hours: 6 }, internal.uploads.purgeUnattached, {});

export default crons;
