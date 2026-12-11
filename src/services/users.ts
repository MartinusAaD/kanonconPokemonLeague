import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { database } from "../firestoreConfig";
import type { FamilyMember, Role, UserDoc } from "../types";

/** Accounts (`users/{uid}`) and their family members */

export type UserWithId = UserDoc & { uid: string };
type MemberFields = Omit<FamilyMember, "id">;

const familyMembersRef = (uid: string) => collection(database, "users", uid, "familyMembers");

/** The account document, or null when it doesn't exist */
export const getUser = async (uid: string): Promise<UserDoc | null> => {
  const snap = await getDoc(doc(database, "users", uid));
  return snap.exists() ? (snap.data() as UserDoc) : null;
};

export const listUsers = async (): Promise<UserWithId[]> => {
  const snap = await getDocs(collection(database, "users"));
  return snap.docs.map((d) => ({ uid: d.id, ...(d.data() as UserDoc) }));
};

/** Create the account document right after sign-up */
export const createUser = (uid: string, data: UserDoc) =>
  setDoc(doc(database, "users", uid), { ...data, createdAt: serverTimestamp() });

export const updateUser = (uid: string, data: Partial<UserDoc>) =>
  updateDoc(doc(database, "users", uid), data);

export const setUserRole = (uid: string, role: Role) => updateUser(uid, { role });

export const listFamilyMembers = async (uid: string): Promise<FamilyMember[]> => {
  const snap = await getDocs(familyMembersRef(uid));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as MemberFields) }));
};

/** Add a family member; returns its new ID */
export const addFamilyMember = async (uid: string, data: MemberFields) => {
  const ref = await addDoc(familyMembersRef(uid), { ...data, createdAt: serverTimestamp() });
  return ref.id;
};

export const updateFamilyMember = (uid: string, memberId: string, data: Partial<MemberFields>) =>
  updateDoc(doc(familyMembersRef(uid), memberId), data);

export const deleteFamilyMember = (uid: string, memberId: string) =>
  deleteDoc(doc(familyMembersRef(uid), memberId));
