# AngularJS Collab Board 📋

A real-time collaboration board built with **AngularJS** and **Socket.io**. Features real-time multi-user note sticky positioning, editing, deletion, and database persistence.

![Frontpage of Website](frontpage.PNG)

---

## 📚 Documentation & Guides

All documentation and deployment guides are available in the **[`docs/`](docs/)** directory:

*   👉 **[Local Development Guide](docs/LOCAL_DEVELOPMENT.md)**: Instructions for running locally using Rancher Desktop / Docker Compose with the `containerd` container engine or local Kubernetes (K3s).
*   👉 **[Production Deployment Guide](docs/PRODUCTION.md)**: Steps on building production-ready Docker containers and deploying to staging/production environments.
*   👉 **[Performance Optimizations Guide](docs/PERFORMANCE_OPTIMIZATIONS.md)**: Comprehensive breakdown of AngularJS 1.x performance audit findings, memory leak fixes, digest cycle optimizations, and strict DI compliance.

---

## 🔧 Environment Variables Reference
| Variable | Description | Default |
| :--- | :--- | :--- |
| `PORT` | Port the app listens on | `3000` |
| `MONGO_URI` | MongoDB connection string | (Uses JSON file if empty) |

---

## 📚 Resources
- [AngularJS (Official Docs)](http://angularjs.org/)
- [Socket.io (Real-time Messaging)](https://socket.io/)