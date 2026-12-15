import crypto from 'node:crypto';
import { projectRepository } from '../repositories/projectRepository.js';
import { NotFoundError } from '../utils/errors.js';

function slugifyName(name) {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'project'}-${suffix}`;
}

export function createProjectService({ projects = projectRepository } = {}) {
  return {
    listProjects(userId) {
      return projects.listByUser(userId);
    },

    async assertProjectOwnership(projectId, userId) {
      const project = await projects.findOwnedById(projectId, userId);
      if (!project) {
        throw new NotFoundError('Project not found', 'PROJECT_NOT_FOUND');
      }
      return project;
    },

    createProject(userId, { name, description }) {
      return projects.create({
        userId,
        name: name.trim(),
        slug: slugifyName(name),
        description: description ?? null,
      });
    },

    async getProject(projectId, userId) {
      return this.assertProjectOwnership(projectId, userId);
    },

    async updateProject(projectId, userId, { name, description }) {
      await this.assertProjectOwnership(projectId, userId);
      const updateData = {};
      if (name !== undefined) updateData.name = name.trim();
      if (description !== undefined) updateData.description = description;
      return projects.updateOwned(projectId, updateData);
    },

    async deleteProject(projectId, userId) {
      await this.assertProjectOwnership(projectId, userId);
      await projects.deleteOwned(projectId);
      return { deleted: true };
    },
  };
}

export const projectService = createProjectService();
