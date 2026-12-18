# Outfit Generator

A personal AI-powered mobile wardrobe, outfit stylist, virtual fitting room, outfit planner, and shopping assistant.

## Development status

Phase 0 complete: planning and technical design. The application will be initialized in Phase 1.

- [Project blueprint and development checklist](docs/project-blueprint.md)

## Planned stack

React Native, Expo, TypeScript, Python, FastAPI, Supabase Auth, PostgreSQL and private Supabase Storage. Android is the first device target, with iOS compatibility maintained throughout development.

## Planned repository structure

```text
mobile/               Expo mobile application
backend/              FastAPI services and image processing
supabase/migrations/  Versioned database schema and access policies
docs/                 Requirements and design decisions
```

Keep credentials in local environment files. Commit example variable names without secret values.
