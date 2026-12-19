import { Prisma, UserProfile } from "@prisma/client";

import { prisma } from "../lib/prisma";

export const createUser = async (name: string): Promise<UserProfile | null> => {
  try {
    const checkUser = await prisma.userProfile.findUnique({
      where: {
        name: name,
      },
    });
    if (!checkUser) {
      const user = await prisma.userProfile.create({
        data: {
          name: name,
        },
      });

      return user;
    } else {
      return null;
    }
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        console.log(
          "There is a unique constraint violation, a new user cannot be created with this name"
        );
      }
    } else if (error instanceof Prisma.PrismaClientUnknownRequestError) {
      console.log("An unknown Prisma error occurred:", error.message);
    }
    console.error(error);
    throw new Error("Error creating user");
  }
};

export const updateUser = async (
  name: string,
  setting: any
): Promise<{ name: string; setting: any } | null> => {
  try {
    await prisma.userProfile.updateMany({
      where: {
        name: name,
      },
      data: {
        setting,
      },
    });
    return { name: name, setting: setting };
  } catch (error) {
    console.error(error);
    throw new Error("Error updating user");
  }
};

export const getUser = async (
  name: string,
  list = true
): Promise<any | null> => {
  try {
    // A missing name used to dump EVERY profile with its watch history. No
    // caller wants that, and the one route reaching here is authenticated but
    // not authorised per-user — so an absent name is now simply "no user".
    if (!name) {
      return null;
    } else {
      // `list` était ignoré : le profil, qui ne lit que `setting.private`,
      // recevait tout l'historique de visionnage à chaque rendu.
      const user = await prisma.userProfile.findFirst({
        where: {
          name: name,
        },
        include: list
          ? {
              WatchListEpisode: {
                orderBy: {
                  createdDate: "desc",
                },
              },
            }
          : undefined,
      });
      return user;
    }
  } catch (error) {
    console.error(error);
    throw new Error("Error getting user");
  }
};

export const deleteUser = async (name: string): Promise<UserProfile | null> => {
  try {
    const user = await prisma.userProfile.delete({
      where: {
        name: name,
      },
    });
    return user;
  } catch (error) {
    console.error(error);
    throw new Error("Error deleting user");
  }
};

