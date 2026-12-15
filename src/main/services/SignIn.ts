export interface SignedInUser {
  // The backend's user id, which every stored request is attributed to.
  id: number;
  // e.g. user001; the user's APIM names start with it.
  userReference?: string;
  // Entra object id: the stable key for everything held about the user.
  oid?: string;
  email: string;
  name: string;
  // From the verified ID token; never stored in this service.
  roles?: string[];
}
