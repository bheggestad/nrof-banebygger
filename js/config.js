// Fyll inn fra Supabase: Project Settings → API. «anon/public»-nøkkelen er laget for å ligge i nettleseren;
// tilgangen styres av radnivåsikkerhet (RLS) i databasen. Bruk ALDRI «service_role»-nøkkelen her.
// Tomme verdier = lokal modus (alt lagres bare i denne nettleseren) – nyttig for testing.
export const CONFIG = {
  supabaseUrl: 'https://qdabsoxufirdunrgcupy.supabase.co',
  supabaseAnonKey: 'sb_publishable_hZebEqiNRShzDrWtJ_i6SA__yrKUqlu',
  appName: 'Ulveklubbens banebygger',
  clubName: '',
};
