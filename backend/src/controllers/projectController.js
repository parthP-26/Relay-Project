import { projectService as defaultProjectService } from '../services/projectService.js';

export function createProjectController({ service = defaultProjectService } = {}) {
  return {
    async list(req, res, next) {
      try {
        const projects = await service.listProjects(req.user.id);
        res.status(200).json({ success: true, data: { projects } });
      } catch (err) {
        next(err);
      }
    },

    async create(req, res, next) {
      try {
        const project = await service.createProject(req.user.id, req.body);
        res.status(201).json({ success: true, data: { project } });
      } catch (err) {
        next(err);
      }
    },

    async getOne(req, res, next) {
      try {
        const project = await service.getProject(req.params.projectId, req.user.id);
        res.status(200).json({ success: true, data: { project } });
      } catch (err) {
        next(err);
      }
    },

    async update(req, res, next) {
      try {
        const project = await service.updateProject(
          req.params.projectId,
          req.user.id,
          req.body
        );
        res.status(200).json({ success: true, data: { project } });
      } catch (err) {
        next(err);
      }
    },

    async remove(req, res, next) {
      try {
        await service.deleteProject(req.params.projectId, req.user.id);
        res.status(200).json({ success: true, message: 'Project deleted successfully' });
      } catch (err) {
        next(err);
      }
    },
  };
}

export const projectController = createProjectController();
